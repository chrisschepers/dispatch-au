(function () {
  const el = document.getElementById('incident-map');
  if (!el || !window.maplibregl) return;
  const center = [Number(el.dataset.lon), Number(el.dataset.lat)];
  el.textContent = '';
  const map = new maplibregl.Map({ container: el, center, zoom: 10, interactive:false,
    style: 'https://tiles.openfreemap.org/styles/positron', preserveDrawingBuffer:true });
  new maplibregl.Marker({ color: '#c8352c' }).setLngLat(center).addTo(map);
  const save = document.getElementById('save-card');
  const share = document.getElementById('share-card');
  const feedback = document.getElementById('card-error');
  const logo = new Image();
  logo.src = '/assets/icon.png';
  map.once('idle',async () => {
    try {
      await logo.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#12273b';
      ctx.fillRect(0,0,1080,1080);
      ctx.drawImage(logo,52,36,68,68);
      function line(text,x,y,font,color,max=976) {
        ctx.fillStyle=color;
        ctx.font=font+' system-ui,sans-serif';
        ctx.fillText(text,x,y,max);
      }
      line('Emergencies Near Me',144,84,'bold 38px','#fff');
      line('SNAPSHOT',810,79,'bold 25px','#ffcf69');
      const source = map.getCanvas();
      const scale = Math.max(1080/source.width,520/source.height);
      const w=1080/scale,h=520/scale;
      ctx.drawImage(source,(source.width-w)/2,(source.height-h)/2,w,h,0,140,1080,520);
      ctx.beginPath();
      ctx.arc(540,400,20,0,Math.PI*2);
      ctx.fillStyle='#d22c23';
      ctx.fill();
      ctx.strokeStyle='white';
      ctx.lineWidth=6;
      ctx.stroke();
      line('OpenFreeMap © OpenMapTiles © OpenStreetMap contributors',52,694,'20px','#b4c9d9');
      line(el.dataset.title,52,768,'bold 46px','#fff');
      line(el.dataset.status,52,827,'bold 34px','#ffcf69');
      line(el.dataset.source+' · Last seen '+new Date(el.dataset.time).toUTCString(),52,886,'28px','#fff');
      line('Approximate location. Check current official advice.',52,964,'27px','#d7e3ed');
      line('emergenciesnearme.online',52,1022,'bold 28px','#fff');
      canvas.toBlob(blob=>{
        if (!blob) return;
        const file=new File([blob],'emergencies-near-me.png',{type:'image/png'});
        save.hidden=false;
        save.onclick=()=>{
          const a=document.createElement('a');
          a.download=file.name;
          a.href=URL.createObjectURL(blob);
          a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        };
        const payload={files:[file],text:el.dataset.title+' '+location.href};
        if (!navigator.canShare?.(payload)) return;
        share.hidden=false;
        share.onclick=async()=>{
          try { await navigator.share(payload); }
          catch(e) { if(e.name!=='AbortError') feedback.textContent='Try saving the card instead.'; }
        };
      },'image/png');
    } catch { feedback.textContent='Card unavailable. You can still share this page link.'; }
  });
})();
