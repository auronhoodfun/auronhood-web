/* Legacy migration intentionally retired before mainnet.
   Kept as a harmless compatibility module for older cached HTML. */
(function(){
  'use strict';
  var STATUS_KEY='auron-v20-migration-status';
  var reuploadRequired=[];
  window.AuronMigrationV20={
    run:function(){
      var status={version:20,retired:true,reuploadRequired:reuploadRequired,completedAt:new Date().toISOString()};
      try{localStorage.setItem(STATUS_KEY,JSON.stringify(status));}catch(_){}
      return Promise.resolve(status);
    },
    status:function(){return {version:20,retired:true,reuploadRequired:reuploadRequired};}
  };
})();
