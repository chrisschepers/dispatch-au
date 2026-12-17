import React,{useEffect,useState} from 'react';
import {View,Text,Linking,Alert,Pressable} from 'react-native';
import {archiefPlaatsen,type ArchiefPlaats} from '../api';
import {useThema} from '../thema';

export function Archief({vraag}:{vraag:string}) {
  const C=useThema();
  const [open,toggle]=useState(false);
  const [plaatsen,set]=useState<ArchiefPlaats[]|null>(null);
  const [fout,fail]=useState(false);
  useEffect(()=>{
    if (!open) return;
    let actief=true;
    fail(false);
    archiefPlaatsen().then(p=>{if(actief)set(p);}).catch(()=>{if(actief)fail(true);});
    return ()=>{actief=false;};
  },[open]);
  const q=vraag.trim().toLowerCase();
  const hits=open && q.length>=2 ? plaatsen?.filter(p=>p.naam.toLowerCase().startsWith(q)).slice(0,6) : [];
  return <View>
    <Pressable onPress={()=>toggle(!open)} accessibilityRole="button" accessibilityState={{expanded:open}}>
      <Text style={{color:C.accent,paddingVertical:12,fontSize:15}}>{open?'Close town history':'Browse 90-day history by town'}</Text>
    </Pressable>
    {open && <Text style={{color:C.textSecondary}}>{fout?'History unavailable. Close and reopen to retry.':!plaatsen?'Loading towns…':q.length<2?'Type a town in the search bar. History opens on the website, outside your filters.':hits?.length?'Town history on the website · all services':'No matching towns with recent reports.'}</Text>}
    {hits?.map(p=><Pressable key={p.pad} accessibilityRole="link"
      onPress={()=>Linking.openURL('https://emergenciesnearme.online'+p.pad).catch(()=>Alert.alert('Could not open town history'))}>
      <Text style={{color:C.accent,paddingVertical:12}}>{p.naam} · {p.aantal} {p.aantal===1?'report':'reports'} ↗</Text>
    </Pressable>)}
  </View>;
}
