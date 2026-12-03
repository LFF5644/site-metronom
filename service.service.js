const svr=this;
const {MetronomApi}=require('metronom-api');
svr.metronom=new MetronomApi();
const serviceLog=(...data)=>log(data.join(' '));

const cacheLifetime=20e3;
const metronomSessionLifetime=60e3*40; // init new Session all 20 min, bugfix xD

svr.clients=new Map();
svr.stations=[];
svr.cache=new Map();
svr.requests=new Map();
svr.running=true;

function publish(client,event,data){
	serviceLog('send event',event,'to client',client.id);
	client.events.push([event,JSON.stringify(data)]);
	if(client.wake){
		client.wake();
		client.wake=null;
	}
}

svr.newClient=()=>{
	const client={
		id:require('crypto').randomBytes(8).toString('hex'),
		stationId:null,
		data:null,
		events:[],
		wake:null,
		closed:false,
	};
	svr.clients.set(client.id,client);
	serviceLog('new EventStream client',client.id,'total',svr.clients.size);
	return client;
};

svr.removeClient=client=>{
	client.closed=true;
	svr.clients.delete(client.id);
	serviceLog('EventStream client disconnected',client.id,'total',svr.clients.size);
	if(client.wake){
		client.wake();
		client.wake=null;
	}
};

svr.sendDepartures=(stationId,data)=>{
	for(const client of svr.clients.values()){
		if(client.stationId!==stationId) continue;
		client.data=data;
		publish(client,'set-departures',data);
	}
};

svr.updateDepartures=stationId=>{
	if(![...svr.clients.values()].some(client=>client.stationId===stationId)) return Promise.resolve();
	if(svr.requests.has(stationId)) return svr.requests.get(stationId);
	const request=(async()=>{
		try{
			const station=await svr.metronom.findStation(stationId);
			serviceLog('fetch departures',station.name,station.id);
			const data=await svr.metronom.getDepartures(station);
			svr.cache.set(station.id,{data,updatedAt:Date.now()});
			serviceLog('departures received',station.name,(data.abfahrt||[]).length);
			svr.sendDepartures(station.id,data);
		}catch(error){
			for(const client of svr.clients.values()){
				if(client.stationId===stationId) publish(client,'set-error',error.message);
			}
		}
	})();
	svr.requests.set(stationId,request);
	request.finally(()=>svr.requests.delete(stationId));
	return request;
};

svr.setStation=async(clientId,stationId)=>{
	const client=svr.clients.get(clientId);
	if(!client) throw new Error('client not exist.');
	const station=await svr.metronom.findStation(stationId);
	serviceLog('station requested',station.name,'by',client.id);
	client.stationId=station.id;
	client.data=null;
	publish(client,'set-station',station.id);
	const cached=svr.cache.get(station.id);
	if(cached){
		serviceLog('departure cache hit',station.name,Date.now()-cached.updatedAt+'ms old');
		client.data=cached.data;
		publish(client,'set-departures',cached.data);
	}
	if(!cached||Date.now()-cached.updatedAt>=cacheLifetime) await svr.updateDepartures(station.id);
};

svr.eventGenerator=async function*(clientId){
	const client=svr.clients.get(clientId);
	if(!client) throw new Error('client not exist.');
	yield ['init-id',client.id];
	if(svr.stations.length){
		yield ['set-stations',JSON.stringify(svr.stations)];
	}else{
		yield ['set-error',JSON.stringify(svr.startError||'Haltestellen konnten nicht geladen werden.')];
	}

	while(svr.running&&!client.closed){
		if(client.events.length===0){
			await new Promise(resolve=>client.wake=resolve);
		}
		while(client.events.length>0){
			if(client.closed) break;
			yield client.events.shift();
		}
	}
};

svr.refresh=async()=>{
	const stationIds=[...new Set([...svr.clients.values()].map(client=>client.stationId).filter(Boolean))];
	await Promise.all(stationIds.filter(stationId=>{
		const cached=svr.cache.get(stationId);
		return !cached||Date.now()-cached.updatedAt>=cacheLifetime;
	}).map(stationId=>svr.updateDepartures(stationId)));
};

try{
	svr.stations=await svr.metronom.getStations();
}catch(error){
	svr.startError=error.message;
		serviceLog('initial data load failed:',error.message);
}

const refreshInterval=setInterval(()=>svr.refresh(),cacheLifetime);
const sessionInterval=setInterval(()=>{
	log('restart metronom-api!');
	delete svr.metronom;
	svr.metronom=new MetronomApi();
},metronomSessionLifetime);

return async()=>{
	svr.running=false;
	clearInterval(refreshInterval);
	clearInterval(sessionInterval);
	for(const client of svr.clients.values()) svr.removeClient(client);
};
