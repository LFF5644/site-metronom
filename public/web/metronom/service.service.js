const svr=this;
const {MetronomApi}=require('./metronom.cjs');
const metronom=new MetronomApi();
const serviceLog=(...data)=>log(data.join(' '));

svr.clients=new Map();
svr.stations=[];
svr.cache=new Map();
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
		stationId:'AH',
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

svr.getDepartures=async stationId=>{
	const station=await metronom.findStation(stationId);
	const cached=svr.cache.get(station.id);
	if(cached&&Date.now()-cached.updatedAt<15e3){
		serviceLog('departure cache hit',station.name);
		return cached.data;
	}
	serviceLog('fetch departures',station.name,station.id);
	const data=await metronom.getDepartures(station);
	svr.cache.set(station.id,{data,updatedAt:Date.now()});
	serviceLog('departures received',station.name,(data.abfahrt||[]).length);
	return data;
};

svr.setStation=async(clientId,stationId)=>{
	const client=svr.clients.get(clientId);
	if(!client) throw new Error('client not exist.');
	const station=await metronom.findStation(stationId);
	serviceLog('station requested',station.name,'by',client.id);
	const data=await svr.getDepartures(station.id);
	client.stationId=station.id;
	client.data=data;
	publish(client,'set-station',station.id);
	publish(client,'set-departures',data);
};

svr.eventGenerator=async function*(clientId){
	const client=svr.clients.get(clientId);
	if(!client) throw new Error('client not exist.');
	yield ['init-id',client.id];
	if(svr.stations.length){
		yield ['set-stations',JSON.stringify(svr.stations)];
		yield ['set-station',JSON.stringify(client.stationId)];
		try{
			client.data=await svr.getDepartures(client.stationId);
			yield ['set-departures',JSON.stringify(client.data)];
		}catch(error){
			yield ['set-error',JSON.stringify(error.message)];
		}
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
	const stationIds=[...new Set([...svr.clients.values()].map(client=>client.stationId))];
	await Promise.all(stationIds.map(async stationId=>{
		try{
			const data=await metronom.getDepartures(stationId);
			svr.cache.set(stationId,{data,updatedAt:Date.now()});
			for(const client of svr.clients.values()){
				if(client.stationId===stationId){
					client.data=data;
					publish(client,'set-departures',data);
				}
			}
		}catch(error){
			for(const client of svr.clients.values()){
				if(client.stationId===stationId) publish(client,'set-error',error.message);
			}
		}
	}));
};

try{
	svr.stations=await metronom.getStations();
	await svr.getDepartures('AH');
}catch(error){
	svr.startError=error.message;
		serviceLog('initial data load failed:',error.message);
}

const refreshInterval=setInterval(()=>svr.refresh(),180e3);

return async()=>{
	svr.running=false;
	clearInterval(refreshInterval);
	for(const client of svr.clients.values()) svr.removeClient(client);
};
