import {BlobNotFoundError,get,head,put} from '@vercel/blob';
const pathname='dashboard/state.json';
let initializing;
async function readExisting(){
 // Blob's metadata API supplies the version token expected by conditional writes.
 // Read it first so a concurrent update during the download invalidates this write.
 let metadata;
 try{metadata=await head(pathname);}catch(error){if(error instanceof BlobNotFoundError)return null;throw error;}
 const result=await get(pathname,{access:'private',useCache:false});
 if(result?.statusCode!==200)return null;
 if(!metadata.etag)throw Error('Missing private storage version');
 return {state:await new Response(result.stream).json(),etag:metadata.etag};
}
export async function loadCloudState(){
 const existing=await readExisting();
 if(existing)return existing;
 if(!initializing)initializing=(async()=>{
  const {collectGarmin}=await import('./garmin.mjs');const {buildState}=await import('./state.mjs');
  const profile=JSON.parse(process.env.INITIAL_PROFILE||'null'),goals=JSON.parse(process.env.INITIAL_GOALS||'null');
  if(!profile||!goals)throw Error('Private initialization settings are missing');
  const raw=await collectGarmin(undefined,{previous:{},persist:false});
  const state=buildState(raw,goals,profile);
  try{await writeCloudState(state);}catch{/* A simultaneous initialization may have won. */}
  return readCloudState();
 })().finally(()=>{initializing=null;});
 return initializing;
}
export async function readCloudState(){
  const result=await readExisting();
  if(!result)throw Error('Private state not initialized');
  return result;
}
export async function writeCloudState(state,etag){
  return put(pathname,JSON.stringify(state),{access:'private',addRandomSuffix:false,contentType:'application/json',...(etag?{ifMatch:etag,allowOverwrite:true}:{allowOverwrite:false})});
}
