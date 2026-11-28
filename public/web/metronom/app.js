const {
	hook_effect,
		hook_dom,
	hook_model,
	init,
	node_dom,
	node_map,
}=window.lui;

const clientLog=(...data)=>console.log('[metronom client]',...data);
const stationStorageKey='metronom.station';

function readSavedStation(){
	try{return localStorage.getItem(stationStorageKey)}catch{return null}
}

function saveStation(station_id){
	try{localStorage.setItem(stationStorageKey,station_id)}catch{}
}

const model={
	init:()=>({
		client_id:null,
		connected:false,
		departures:null,
		departuresByStation:{},
		error:null,
		initialStationRequested:false,
		loading:false,
		station_id:readSavedStation()||'AH',
		stations:[],
	}),
	modify:(state,changes)=>({...state,...(typeof changes==='function'?changes(state):changes)}),
};

async function makeRequest(client_id,action,data={}){
	clientLog('POST start',action,{client_id,data});
	try{
		const response=await fetch('/web/metronom/post.api',{
			method:'post',
			headers:{'Content-Type':'application/json'},
			body:JSON.stringify({
				...data,
				action,
				client_id,
			}),
		});
		const message=(await response.text()).trim();
		clientLog('POST response',action,response.status,message);
		if(!response.ok||message!=='OK') throw new Error(message||'Anfrage fehlgeschlagen.');
	}catch(error){
		console.error('[metronom client] POST failed',action,error);
		throw error;
	}
}

function initialiseStream(actions){
	const url='/web/metronom/get.events';
	let client_id=null;
	clientLog('EventSource opening',url);
	const stream=new EventSource(url);
	stream.onopen=()=>{
		clientLog('EventSource open',url);
		actions.modify({connected:true});
	};
	stream.onerror=event=>{
		console.error('[metronom client] EventSource error',{
			url,
			readyState:stream.readyState,
			event,
		});
		actions.modify({connected:false});
	};
	stream.addEventListener('init-id',event=>{
		client_id=event.data;
		clientLog('SSE init-id',client_id);
		actions.modify({client_id});
	});
	stream.addEventListener('set-stations',event=>{
		const stations=JSON.parse(event.data);
		clientLog('SSE set-stations',stations.length);
		const saved=readSavedStation();
		const station_id=stations.some(item=>item.id===saved)
			?saved
			:stations.some(item=>item.id==='AH')?'AH':stations[0]?.id;
		const shouldRequest=Boolean(client_id&&station_id);
		if(shouldRequest){
			saveStation(station_id);
			clientLog('request saved station',station_id,'for',client_id);
		}
		actions.modify({stations,station_id,initialStationRequested:shouldRequest,loading:shouldRequest});
		if(shouldRequest) makeRequest(client_id,'set_station',{station_id}).catch(error=>
			actions.modify({error:error.message,loading:false})
		);
	});
	stream.addEventListener('set-station',event=>{
		let station_id;
		try{
			station_id=JSON.parse(event.data);
		}catch{
			station_id=event.data;
		}
		clientLog('SSE set-station',station_id);
		actions.modify({station_id});
	});
	stream.addEventListener('set-departures',event=>{
		const departures=JSON.parse(event.data);
		clientLog('SSE set-departures',departures.name,departures.abfahrt?.length||0);
		actions.modify(state=>{
			const station=state.stations.find(item=>item.name===departures.name);
			if(!station) return {departures,error:null,loading:false};
			const departuresByStation={...state.departuresByStation,[station.id]:departures};
			return {departuresByStation,departures,error:null,loading:false};
		});
	});
	stream.addEventListener('set-error',event=>{
		const error=JSON.parse(event.data);
		console.error('[metronom client] SSE set-error',error);
		actions.modify({error,loading:false});
	});
	return stream;
}

function DepartureRow({I}){
	const delayed=I.prognose&&I.prognose!=='pünktlich';
	hook_dom('tr');
	return[
		node_dom('td',{
			innerText:I.zeit||'–',
		}),
		node_dom('td',{
			innerText:[I.linie,I.zug].filter(Boolean).join(' '),
		}),
		node_dom('td',{
			innerText:I.ziel||'–',
		}),
		node_dom('td',{
			innerText:I.prognose||'–',
			className:delayed?'delay':'',
		}),
	];
}

function StationOption({I,station_id}){
	hook_dom('option',{
		value:I.id,
		selected:I.id===station_id,
		innerText:I.name,
	});
	return null;
}

init(()=>{
	const [state,actions]=hook_model(model);
	hook_effect(()=>{
		const stream=initialiseStream(actions);
		return ()=>stream.close();
	},[true]);
	hook_effect((station_id,stations)=>{
		if(!stations.length) return;
		const select=document.getElementById('station');
		if(!select) return;
		select.value=station_id;
		clientLog('select synchronized',station_id,select.value,'options',select.options.length,
			Boolean(Array.from(select.options).find(option=>option.value===station_id)));
	},[state.station_id,state.stations,state.departures]);

	return[
		node_dom('header',null,[
			node_dom('h1[innerText=metronom Live-Fahrplan]'),
		node_dom('span[id=connection]',{
				D:{online:String(state.connected)},
				innerText:state.connected?'Live-Verbindung aktiv':'Verbinde …',
			}),
		]),
		node_dom('section[className=controls]',null,[
			node_dom('label[for=station][innerText=Haltestelle]'),
			node_dom('select[id=station]',{
				value:state.station_id,
				disabled:!state.connected||!state.client_id||!state.initialStationRequested,
				onchange:async event=>{
					const station_id=event.target.value;
					const station_id_old=state.station_id;
					saveStation(station_id);
			actions.modify(state=>({
				error:null,
				station_id,
				departures:state.departuresByStation[station_id]||state.departures,
				loading:true,
			}));
					try{
						await makeRequest(state.client_id,'set_station',{station_id});
					}catch(error){
			actions.modify(state=>({error:error.message,station_id:station_id_old,loading:false}));
					}
				},
			},[
				node_map(StationOption,state.stations,{station_id:state.station_id}),
			]),
			state.departures&&node_dom('span',{
				innerText:'Stand: '+(state.departures.stand||'–'),
			}),
			state.loading&&node_dom('span[innerText=Aktualisiere Abfahrten …]'),
		]),
		node_dom('p[id=error]',{
			innerText:state.error||'',
		}),
		!state.departures&&node_dom('p[innerText=Fahrplandaten werden geladen …]'),
		state.departures&&!state.loading&&node_dom('table',null,[
			node_dom('thead',null,[
				node_dom('tr',null,[
					node_dom('th[innerText=Abfahrt]'),
					node_dom('th[innerText=Zug]'),
					node_dom('th[innerText=Ziel]'),
					node_dom('th[innerText=Status]'),
				]),
			]),
			node_dom('tbody',null,[
				state.departures.abfahrt?.length
				?node_map(DepartureRow,state.departures.abfahrt.map((item,index)=>({
					id:(item.zug||'zug')+'-'+index,
					zeit:item.zeit||'',
					linie:item.linie||'',
					zug:item.zug||'',
					ziel:item.ziel||'',
					prognose:item.prognose||'',
				})))
				:node_dom('tr',null,[node_dom('td[colspan=4][innerText=Keine Abfahrten gefunden.]')]),
			]),
		]),
		node_dom('footer[innerText=Live-Daten von der metronom-Webseite.]'),
	];
});
