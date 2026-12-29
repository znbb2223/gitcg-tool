// Only spectator sessions set this attribute. Never adjust the rules clock.
export function playbackMs(ms:number){
  const speed=document.body.dataset.duelSpeed;
  return ms/(speed==='4'?4:speed==='2'?2:1);
}
