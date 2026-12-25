const approved = new Map([
  ['https://fulfilment.site','/'],
  ['https://operationrecord1.github.io','/fulfillment-carrier/']
]);
export function callbackURL(location, flow) {
  if (!['signup','recovery'].includes(flow) || !approved.has(location.origin) || approved.get(location.origin)!==location.pathname) throw new Error('Authentication is unavailable on this site address.');
  return location.origin + location.pathname + (flow==='recovery'?'#reset-password':'');
}
export function parseCallback(location) {
  const q=new URLSearchParams(location.search);
  const h=new URLSearchParams(location.hash.slice(1));
  const get=k=>q.get(k)||h.get(k);
  const type=get('type'),code=get('code'),tokenHash=get('token_hash'),access=get('access_token'),refresh=get('refresh_token');
  const recovery=type==='recovery'||location.hash==='#reset-password';
  const error=get('error')||get('error_code')||get('error_description');
  if (!error&&!code&&!tokenHash&&!access&&!refresh) return null;
  // Only the configured Supabase redirect origins are accepted.
  if (!approved.has(location.origin)||approved.get(location.origin)!==location.pathname) return {error:true,recovery};
  if(error || (!!access!==!!refresh) || [!!code,!!tokenHash,!!access].filter(Boolean).length!==1) return {error:true,recovery};
  if(tokenHash && !['signup','email','recovery','invite','magiclink'].includes(type)) return {error:true,recovery};
  // PKCE recovery is explicitly identified by the configured route, and its code must exchange.
  return {recovery, type, code, tokenHash, access, refresh};
}
async function checked(result){const r=await result;if(r.error)throw r.error;return r.data;}
export async function verifiedSession(auth, candidate) {
  if (!candidate?.user?.id) return null;
  const {user}=await checked(auth.getUser(candidate.access_token));
  return user?.id===candidate.user.id ? {...candidate,user} : null;
}
export async function consumeCallback(auth, callback){
  if (!callback || callback.error) throw new Error('Invalid or expired link.');
  let data;
  if(callback.code) data=await checked(auth.exchangeCodeForSession(callback.code));
  else if(callback.tokenHash) data=await checked(auth.verifyOtp({token_hash:callback.tokenHash,type:callback.type}));
  else data=await checked(auth.setSession({access_token:callback.access,refresh_token:callback.refresh}));
  const session=await verifiedSession(auth,data.session);
  if(!session) throw new Error('Invalid or expired link.');
  return {session,recovery:callback.recovery};
}
export function validatePassword(password,confirm) {
  if(typeof password!=='string'||password.length<10) throw new Error('Choose a password at least 10 characters long.');
  if(password!==confirm) throw new Error('The passwords do not match.');
}
export async function register(auth,loc,d){
  validatePassword(d.password,d.confirm);
  return checked(auth.signUp({email:d.email.trim(),password:d.password,options:{data:{full_name:d.full_name.trim()},emailRedirectTo:callbackURL(loc,'signup')}}));
}
export function resendConfirmation(auth,loc,email){return checked(auth.resend({type:'signup',email:email.trim(),options:{emailRedirectTo:callbackURL(loc,'signup')}}));}
export function sendRecovery(auth,loc,email){return checked(auth.resetPasswordForEmail(email.trim(),{redirectTo:callbackURL(loc,'recovery')}));}
export async function signIn(auth,d){const data=await checked(auth.signInWithPassword({email:d.email.trim(),password:d.password}));const s=await verifiedSession(auth,data.session);if(!s)throw new Error('Session not verified.');return s;}
export async function finishRecovery(auth,grant,session,d){
  validatePassword(d.password,d.confirm);
  if(!grant||grant!==session?.user?.id||!(await verifiedSession(auth,session)))throw new Error('Request a new password reset link.');
  return checked(auth.updateUser({password:d.password}));
}
