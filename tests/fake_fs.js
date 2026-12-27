// Fake backup folder (File System Access API), used by disk_backup_test.py and backup_complete_test.py.
window.__FS={files:{}, perm:'granted', reqAnswer:'granted', failWrite:false, reqCalls:0, reqNoGesture:0, pickerCalls:0};
window.__mkHandle=function(){ return {
  kind:'directory', name:'bk',
  queryPermission:function(){ return Promise.resolve(__FS.perm); },
  requestPermission:function(){ __FS.reqCalls++;
    if(!(navigator.userActivation && navigator.userActivation.isActive)){ __FS.reqNoGesture++; return Promise.reject(new DOMException('User activation is required','SecurityError')); }
    __FS.perm=__FS.reqAnswer; return Promise.resolve(__FS.perm); },
  getFileHandle:function(name,o){
    if(!(name in __FS.files) && !(o&&o.create)) return Promise.reject(new DOMException('not found','NotFoundError'));
    return Promise.resolve({kind:'file', name:name,
      getFile:function(){ return Promise.resolve(new File([__FS.files[name]||''], name)); },
      createWritable:function(){ var buf=''; return Promise.resolve({
        write:function(c){ if(__FS.failWrite) return Promise.reject(new Error('disk full')); buf+=c; return Promise.resolve(); },
        close:function(){ __FS.files[name]=buf; return Promise.resolve(); } }); } }); },
  values:function(){ var n=Object.keys(__FS.files), i=0; var it={ next:function(){ return Promise.resolve(i<n.length?{done:false,value:{kind:'file',name:n[i++]}}:{done:true}); } };
    it[Symbol.asyncIterator]=function(){ return it; }; return it; }
}; };
window.showDirectoryPicker=function(){ __FS.pickerCalls++; __FS.perm='granted'; return Promise.resolve(__mkHandle()); };
