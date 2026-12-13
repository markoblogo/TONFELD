(()=>{
    const dialog=document.getElementById('quick-note'),input=document.getElementById('quick-text');
    window.electronAPI.onQuickNote(time=>{
        document.getElementById('quick-time').textContent=time;
        dialog.returnValue='cancel';
        input.value='';
        dialog.showModal();
        input.focus();
    });
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    dialog.addEventListener('close',()=>window.electronAPI.submitQuickNote(dialog.returnValue==='save'?input.value:null));
})();
