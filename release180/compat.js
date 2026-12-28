// Only installed on the pre-105 CSS route. Mirror the small set of relative
// selectors in this build, without scanning the tree during animations.
(() => {
  // Web Animations in Chromium 83 exposes finish/cancel but not finished.
  if (typeof Animation !== 'undefined' && !('finished' in Animation.prototype)) {
    Object.defineProperty(Animation.prototype,'finished',{configurable:true,get(){
      const animation=this;
      if(animation.playState==='finished')return Promise.resolve(animation);
      return new Promise((resolve,reject)=>{
        function settle(event){
          animation.removeEventListener('finish',settle);
          animation.removeEventListener('cancel',settle);
          if(event.type==='finish')resolve(animation);else reject(new DOMException('Animation cancelled','AbortError'));
        }
        animation.addEventListener('finish',settle);animation.addEventListener('cancel',settle);
      });
    }});
  }
  const rules = __RELATIONS__;
  let pending = false;
  function update() {
    pending = false;
    for (const [subject, test, attr] of rules) {
      for (const el of document.querySelectorAll(subject)) {
        const yes = test[0] === '+' ? !!el.nextElementSibling?.matches(test.slice(1)) :
          !!el.querySelector(test[0] === '>' ? ':scope ' + test : test);
        if (yes !== el.hasAttribute(attr)) el.toggleAttribute(attr, yes);
      }
    }
  }
  function schedule(){ if (!pending) { pending = true; requestAnimationFrame(update); } }
  new MutationObserver(schedule).observe(document.documentElement, {
    subtree:true, childList:true, attributes:true,
    attributeFilter:['class','data-clear38','data-open','data-status','data-clickable','data-cast','data-collapsed','checked']
  });
  document.addEventListener('change',schedule,true);
  document.addEventListener('click',schedule,true);
  schedule();
})();
