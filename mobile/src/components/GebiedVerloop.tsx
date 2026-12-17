import React, { useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { haalGebieden } from '../api';
import { useThema } from '../thema';
import { MiniKaart } from './MiniKaart';
import { KAART_BESCHIKBAAR } from '../kaartBeschikbaar';

export function GebiedVerloop({id,lat,lon,warning}:{id:string;lat:number;lon:number;warning:boolean}) {
  const C = useThema();
  const [history,setHistory] = useState<Awaited<ReturnType<typeof haalGebieden>>>([]);
  const [index,select] = useState(0);
  useEffect(()=>{
    let active=true;
    if (KAART_BESCHIKBAAR) haalGebieden(id).then(list=>{
      if (active) {setHistory(list);select(0);}
    }).catch(()=>{});
    return ()=>{active=false;};
  },[id]);
  const frame=history[index];
  if (!frame || history.length<2) return null;
  const change = (step:number) => {
    const disabled = !history[index+step];
    return <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{disabled}}
      onPress={()=>select(index+step)} style={{paddingVertical:14,opacity:disabled?0.35:1}}>
      <Text style={{color:C.accent,fontWeight:'600'}}>{step<0?'Earlier':'Later'}</Text>
    </Pressable>;
  };
  return <View style={{marginVertical:14,gap:8}}>
    <Text accessibilityRole="header" style={{color:C.textPrimary,fontSize:18,fontWeight:'600'}}>{warning?'Past warning areas':'Published area history'}</Text>
    <Text style={{color:C.textSecondary}}>Historical snapshots only. These outlines may be warning areas and do not show the current fire front. Each map fits its own outline.</Text>
    <MiniKaart key={frame.at} lat={lat} lon={lon} kleur={C.accent} gebied={frame.shape} niveau={0}/>
    <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap'}}>
      {change(-1)}
      <Text accessibilityLiveRegion="polite" style={{color:C.textPrimary}}>{new Date(frame.at).toLocaleString('en-AU',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})} · {index+1}/{history.length}</Text>
      {change(1)}
    </View>
  </View>;
}
