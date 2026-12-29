// Direct Web builds need the same guarded fallback as the old Android CSS route.
if (typeof Animation !== 'undefined' && !('finished' in Animation.prototype)) {
  Object.defineProperty(Animation.prototype,'finished',{configurable:true,get(this:Animation){
    if(this.playState==='finished'){return Promise.resolve(this);}
    return new Promise<Animation>((resolve,reject)=>{
      const settle=(event:Event)=>{
        this.removeEventListener('finish',settle);
        this.removeEventListener('cancel',settle);
        if(event.type==='finish'){resolve(this);}
        else{reject(new DOMException('Animation cancelled','AbortError'));}
      };
      this.addEventListener('finish',settle);
      this.addEventListener('cancel',settle);
    });
  }});
}
