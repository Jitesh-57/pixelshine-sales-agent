const enc=new TextEncoder(),scopes="openid profile email w_member_social";
const escapeHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const html=(title,body,status=200,formAction="'self'")=>new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · PixelShine</title><style>body{font:16px system-ui;background:#0b0b0e;color:#fff;margin:auto;max-width:720px;padding:48px 22px}p,small{color:#bec0cc}a{color:#ff934e}input,textarea{display:block;width:100%;box-sizing:border-box;border:1px solid #575762;border-radius:8px;background:#24242a;color:#fff;padding:12px;margin:8px 0 18px;font:inherit}input[type=checkbox]{width:auto;display:inline}button,.button{background:#ff7a2f;padding:13px 20px;border:0;border-radius:8px;color:#111;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block;margin:12px 0}button:disabled{opacity:.4}hr{border:0;border-top:1px solid #41414a;margin:28px 0}</style></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>`,{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action "+formAction+"; base-uri 'none'; frame-ancestors 'none'"}});
const base64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const random=()=>base64(crypto.getRandomValues(new Uint8Array(24)));
async function sign(secret,text){const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return base64(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(text))))}
function same(a,b){a=enc.encode(String(a));b=enc.encode(String(b));if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a[i]^b[i];return x===0}
function getCookie(req,name){return (req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="))?.slice(name.length+1)||""}
function cookie(name,value,age=43200){return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`}
async function isAdmin(req,env){let s=getCookie(req,"ps_session"),i=s.lastIndexOf(".");if(i<0)return false;let data=s.slice(0,i);return Number(data.split(".")[0])>Date.now()&&same(s.slice(i+1),await sign(env.SESSION_SECRET,data))}
function originOK(req){return req.headers.get("Origin")===new URL(req.url).origin}
const db=env=>env.STORE.get(env.STORE.idFromName("owner"));
async function storage(env,path,method="GET",body){let r=await db(env).fetch("https://internal"+path,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw Error("Database unavailable");return r.json()}
const redirect=(path,header={})=>new Response(null,{status:303,headers:{Location:path,...header}});
const login=(error="")=>html("PixelShine Sales Agent",`<p>Private publishing console</p>${error?"<p>"+escapeHtml(error)+"</p>":""}<form action="/login" method="post"><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button>Sign in</button></form>`);
async function linkedin(url,token,options={},version="202611"){const res=await fetch(url,{...options,headers:{Authorization:"Bearer "+token,"Linkedin-Version":version,"X-Restli-Protocol-Version":"2.0.0",...options.headers}});if(!res.ok){let detail={};try{detail=await res.json()}catch{};const safeCode=String(detail.code||detail.serviceErrorCode||"").replace(/[^a-zA-Z0-9_.-]/g,"").slice(0,80);const message=String(detail.message||"").split(token).join("[REDACTED]").replace(/Bearer\s+\S+/gi,"[REDACTED]").slice(0,700);console.error("LinkedIn API diagnostic",JSON.stringify({status:res.status,endpoint:new URL(url).pathname,code:safeCode,message}));throw Error("LinkedIn API returned "+res.status)}return res}
async function publish(text,image,account,version){let author="urn:li:person:"+account.sub,content;
 if(image){const r=await linkedin("https://api.linkedin.com/rest/images?action=initializeUpload",account.token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initializeUploadRequest:{owner:author}})},version);
 const d=(await r.json()).value;if(!d?.uploadUrl?.startsWith("https://")||!d?.image)throw Error("No LinkedIn upload location");
 const uploaded=await fetch(d.uploadUrl,{method:"PUT",headers:{"Content-Type":image.type},body:await image.arrayBuffer()});if(!uploaded.ok)throw Error("LinkedIn image upload failed");content={media:{id:d.image,altText:"AI-generated product creative concept"}}}
 const body={author,commentary:text,visibility:"PUBLIC",distribution:{feedDistribution:"MAIN_FEED",targetEntities:[],thirdPartyDistributionChannels:[]},lifecycleState:"PUBLISHED"};
 if(content)body.content=content;
 const res=await linkedin("https://api.linkedin.com/rest/posts",account.token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)},version);
 return res.headers.get("x-restli-id")||"Posted";
}
export default {async fetch(req,env){const url=new URL(req.url),path=url.pathname;

 const oauthScope="linkedin.publish";
 const oauthReady=!!(env.STORE&&env.SESSION_SECRET&&env.ADMIN_PASSWORD&&env.MCP_ACCESS_TOKEN);
 const challengeHeader=()=>new Response(null,{status:401,headers:{"WWW-Authenticate":'Bearer resource_metadata="'+url.origin+'/.well-known/oauth-protected-resource/mcp"'}});
 const oauthError=(error,status=400)=>json({error},status);
 if(path==="/.well-known/oauth-protected-resource/mcp"||path==="/.well-known/oauth-protected-resource")return json({resource:url.origin+"/mcp",authorization_servers:[url.origin],scopes_supported:[oauthScope],bearer_methods_supported:["header"]});
 if(path==="/.well-known/oauth-authorization-server")return json({issuer:url.origin,authorization_endpoint:url.origin+"/oauth/authorize",token_endpoint:url.origin+"/oauth/token",registration_endpoint:url.origin+"/oauth/register",response_types_supported:["code"],grant_types_supported:["authorization_code"],token_endpoint_auth_methods_supported:["none"],code_challenge_methods_supported:["S256"],scopes_supported:[oauthScope]});
 if(path.startsWith("/oauth/")&&!oauthReady)return oauthError("temporarily_unavailable",503);
 const allowedRedirect=s=>{
 if(typeof s!=="string")return false;
 if(["https://chatgpt.com/connector_platform_oauth_redirect","https://chat.openai.com/connector_platform_oauth_redirect","https://platform.openai.com/apps-manage/oauth"].includes(s))return true;
 const match=/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):([1-9][0-9]{0,4})\/callback(?:\/[A-Za-z0-9_-]+)?$/.exec(s);
 return match!==null&&match[0]===s&&Number(match[1])<=65535;
 };
 if(path==="/oauth/register"&&req.method==="POST"){
 let x;try{x=await req.json()}catch{return oauthError("invalid_client_metadata")}
 if(!Array.isArray(x.redirect_uris)||!x.redirect_uris.length||!x.redirect_uris.every(allowedRedirect)||(x.token_endpoint_auth_method&&x.token_endpoint_auth_method!=="none"))return oauthError("invalid_client_metadata");
 const client_id=random();await storage(env,"/oauth/save","POST",{key:"client:"+client_id,value:{redirect_uris:x.redirect_uris,expires:Date.now()+86400000*365}});
 return json({client_id,redirect_uris:x.redirect_uris,token_endpoint_auth_method:"none",grant_types:["authorization_code"],response_types:["code"]},201);
 }
 if(path==="/oauth/authorize"&&(req.method==="GET"||req.method==="POST")){
 const f=req.method==="POST"?await req.formData():url.searchParams;
 const x=Object.fromEntries(["client_id","redirect_uri","response_type","code_challenge","code_challenge_method","state","scope","resource"].map(k=>[k,String(f.get(k)||"")]));
 if(!/^[A-Za-z0-9_-]{32}$/.test(x.client_id)||!allowedRedirect(x.redirect_uri)||x.response_type!=="code"||x.code_challenge_method!=="S256"||!/^[A-Za-z0-9_-]{43}$/.test(x.code_challenge)||(x.scope&&x.scope!==oauthScope)||(x.resource&&x.resource!==url.origin+"/mcp"))return oauthError("invalid_request");
 const client=await storage(env,"/oauth/get?key="+encodeURIComponent("client:"+x.client_id));if(!client.value?.redirect_uris.includes(x.redirect_uri))return oauthError("invalid_client");
 if(req.method==="GET")return html("Authorize PixelShine Sales Agent",'<p>Allow ChatGPT to access your private LinkedIn publishing tools. Public posts still require your explicit approval.</p><form method="post" action="/oauth/authorize">'+Object.entries(x).map(([k,v])=>'<input type="hidden" name="'+k+'" value="'+escapeHtml(v)+'">').join("")+'<label>Dashboard password<input type="password" name="password" required autocomplete="current-password"></label><button type="submit">Authorize</button></form>',200,"'self' "+new URL(x.redirect_uri).origin);
 if(!originOK(req))return oauthError("invalid_request",403);
 const ip=req.headers.get("CF-Connecting-IP")||"unknown";if(!(await storage(env,"/rate?ip="+encodeURIComponent(ip))).allowed)return oauthError("access_denied",429);
 if(!same(await sign(env.SESSION_SECRET,String(f.get("password")||"")),await sign(env.SESSION_SECRET,env.ADMIN_PASSWORD))){await storage(env,"/fail","POST",{ip});return oauthError("access_denied",403)}
 await storage(env,"/clear","POST",{ip});const code=random();await storage(env,"/oauth/save","POST",{key:"code:"+code,value:{...x,expires:Date.now()+300000}});
 const dest=new URL(x.redirect_uri);dest.searchParams.set("code",code);if(x.state)dest.searchParams.set("state",x.state);return redirect(dest.toString());
 }
 if(path==="/oauth/token"&&req.method==="POST"){
 const f=await req.formData(),code=String(f.get("code")||""),verifier=String(f.get("code_verifier")||"");
 if(f.get("grant_type")!=="authorization_code"||!/^[A-Za-z0-9_-]{32}$/.test(code)||!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier))return oauthError("invalid_grant");
 const challenge=base64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(verifier))));
 const consumed=await storage(env,"/oauth/consume","POST",{key:"code:"+code,client_id:String(f.get("client_id")||""),redirect_uri:String(f.get("redirect_uri")||""),challenge});
 if(!consumed.ok)return oauthError("invalid_grant");
 const token=random()+random();const hash=await sign(env.SESSION_SECRET,token);await storage(env,"/oauth/save","POST",{key:"token:"+hash,value:{expires:Date.now()+3600000,scope:oauthScope}});
 return json({access_token:token,token_type:"Bearer",expires_in:3600,scope:oauthScope});
 }
 if(path==="/mcp"&&req.method!=="POST")return new Response(null,{status:405,headers:{Allow:"POST"}});
 if(path==="/mcp"&&req.method==="POST"){
 if(!env.MCP_ACCESS_TOKEN||!env.SESSION_SECRET)return json({error:"MCP not configured"},503);
 const supplied=req.headers.get("Authorization")||"";
 if(!supplied.startsWith("Bearer "))return challengeHeader();
 const bearer=supplied.slice(7);if(!same(await sign(env.SESSION_SECRET,bearer),await sign(env.SESSION_SECRET,env.MCP_ACCESS_TOKEN))){if(!/^[A-Za-z0-9_-]{64}$/.test(bearer))return challengeHeader();const grant=await storage(env,"/oauth/get?key="+encodeURIComponent("token:"+await sign(env.SESSION_SECRET,bearer)));if(!grant.value||grant.value.scope!==oauthScope)return challengeHeader();}
 if(Number(req.headers.get("Content-Length")||0)>12000000)return json({error:"Request too large"},413);
 let q;try{const raw=await req.text();if(raw.length>12000000)return json({error:"Request too large"},413);q=JSON.parse(raw)}catch{return json({error:"Invalid JSON"},400)}
 const reply=result=>json({jsonrpc:"2.0",id:q.id,result});
 const fail=(code,message)=>json({jsonrpc:"2.0",id:q.id??null,error:{code,message}});
 if(q.method==="initialize")return reply({protocolVersion:"2025-03-26",capabilities:{tools:{}},serverInfo:{name:"pixelshine-sales-agent",version:"1.1.0"}});
 if(q.id===undefined)return new Response(null,{status:202});
 if(q.method==="ping")return reply({});
 if(q.method==="tools/list")return reply({tools:[{name:"publish_linkedin_post",description:"Publish the exact caption and optional image to the owner's public LinkedIn feed only after explicit user approval. Never retry automatically.",inputSchema:{type:"object",properties:{caption:{type:"string",maxLength:2800},approved:{type:"boolean"},imageBase64:{type:"string"},imageType:{type:"string",enum:["image/png","image/jpeg","image/webp"]}},required:["caption","approved"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:true}},{name:"linkedin_status",description:"Check whether the owner LinkedIn connection is active",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true}},{name:"prepare_linkedin_post",description:"Prepare a public post for owner approval in the secure publishing dashboard. Does not publish.",inputSchema:{type:"object",properties:{caption:{type:"string",maxLength:2800}},required:["caption"],additionalProperties:false}}]});
 if(q.method==="tools/call"){const name=q.params?.name;if(name==="linkedin_status"){const a=await storage(env,"/account");return reply({content:[{type:"text",text:JSON.stringify({connected:!!(a.connected&&a.expiresAt>Date.now())})}]})}
 if(name==="publish_linkedin_post"){
 const args=q.params?.arguments||{},caption=args.caption;
 if(args.approved!==true||typeof caption!=="string"||!caption.trim()||caption.length>2800)return fail(-32602,"Exact post approval and valid caption required");
 let img=null;
 if(args.imageBase64){try{if(!["image/png","image/jpeg","image/webp"].includes(args.imageType)||args.imageBase64.length>11184812)throw Error();const raw=atob(args.imageBase64);if(raw.length>8388608)throw Error();img=new Blob([Uint8Array.from(raw,x=>x.charCodeAt(0))],{type:args.imageType})}catch{return fail(-32602,"Invalid image")}}
 const account=await storage(env,"/account?includeToken=1");if(!account.token||account.expiresAt<=Date.now())return fail(-32000,"Reconnect LinkedIn");
 try{const id=await publish(caption,img,account,env.LINKEDIN_VERSION||"202611");return reply({content:[{type:"text",text:JSON.stringify({published:true,id})}]})}catch{return reply({isError:true,content:[{type:"text",text:"Publishing outcome uncertain. Check LinkedIn before retrying."}]})}
 }
 if(name==="prepare_linkedin_post"){const caption=q.params?.arguments?.caption;if(typeof caption!=="string"||!caption.trim()||caption.length>2800)return fail(-32602,"Invalid caption");return reply({content:[{type:"text",text:JSON.stringify({caption,approvalUrl:url.origin+"/",published:false})}]})}return fail(-32602,"Unknown tool")}
 return fail(-32601,"Method not found");
 }
 if(path==="/health")return json({ok:true,service:"pixelshine-sales-agent",configured:!!(env.STORE&&env.LINKEDIN_CLIENT_ID&&env.LINKEDIN_CLIENT_SECRET&&env.ADMIN_PASSWORD&&env.SESSION_SECRET)});
 if(!env.STORE||!env.LINKEDIN_CLIENT_ID||!env.LINKEDIN_CLIENT_SECRET||!env.ADMIN_PASSWORD||!env.SESSION_SECRET)return html("Configuration required","<p>Set LinkedIn Client ID, Client Secret, admin password, and session secret in Cloudflare Worker secrets.</p>",503);
 try{
 if(path==="/login"&&req.method==="GET")return login();
 if(path==="/login"&&req.method==="POST"){if(!originOK(req))return html("Forbidden","Invalid origin",403);const ip=req.headers.get("CF-Connecting-IP")||"unknown";const rate=await storage(env,"/rate?ip="+encodeURIComponent(ip));if(!rate.allowed)return login("Too many attempts");let f=await req.formData();const a=await sign(env.SESSION_SECRET,env.ADMIN_PASSWORD),b=await sign(env.SESSION_SECRET,String(f.get("password")||""));if(!same(a,b)){await storage(env,"/fail","POST",{ip});return login("Incorrect password")}await storage(env,"/clear","POST",{ip});let data=(Date.now()+43200000)+"."+random();return redirect("/",{"Set-Cookie":cookie("ps_session",data+"."+await sign(env.SESSION_SECRET,data))})}
 if(!await isAdmin(req,env))return req.method==="GET"?login():html("Unauthorized","Log in first",401);
 if(path==="/logout"&&req.method==="POST"){if(!originOK(req))return html("Forbidden","Invalid origin",403);return redirect("/login",{"Set-Cookie":cookie("ps_session","",0)})}
 if(path==="/auth/linkedin"&&req.method==="GET"){let state=random(),a=new URL("https://www.linkedin.com/oauth/v2/authorization");Object.entries({response_type:"code",client_id:env.LINKEDIN_CLIENT_ID,redirect_uri:url.origin+"/auth/callback",state,scope:scopes}).forEach(([k,v])=>a.searchParams.set(k,v));return new Response(null,{status:302,headers:{Location:a.toString(),"Set-Cookie":cookie("ps_oauth",state,600)}})}
 if(path==="/auth/callback"&&req.method==="GET"){let code=url.searchParams.get("code"),state=url.searchParams.get("state");if(!code||!state||!same(state,getCookie(req,"ps_oauth")))return html("Invalid authorization","LinkedIn OAuth state mismatch",400);
 let res=await fetch("https://www.linkedin.com/oauth/v2/accessToken",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:url.origin+"/auth/callback",client_id:env.LINKEDIN_CLIENT_ID,client_secret:env.LINKEDIN_CLIENT_SECRET})});
 if(!res.ok)throw Error("LinkedIn OAuth exchange failed");let token=await res.json();if(!token.access_token||!token.expires_in)throw Error("Invalid LinkedIn token");
 let info=await fetch("https://api.linkedin.com/v2/userinfo",{headers:{Authorization:"Bearer "+token.access_token}});if(!info.ok)throw Error("LinkedIn userinfo failed");
 let person=await info.json();if(!person.sub)throw Error("LinkedIn user ID missing");let saved=await storage(env,"/connect","POST",{sub:person.sub,name:person.name||"LinkedIn member",token:token.access_token,expiresAt:Date.now()+Number(token.expires_in)*1000});
 if(!saved.allowed)return html("Account mismatch","This service is locked to the original LinkedIn owner",403);
 return redirect("/",{"Set-Cookie":cookie("ps_oauth","",0)})}
 if(path==="/"&&req.method==="GET"){let a=await storage(env,"/account"),connected=!!(a.connected&&a.expiresAt>Date.now());return html("PixelShine Sales Agent",`<p>Use GPT to generate approved image concepts, download them, and upload one here.</p><p>LinkedIn: ${connected?"Connected as "+escapeHtml(a.name):"Not connected or token expired"}</p><a class="button" href="/auth/linkedin">Connect / reconnect LinkedIn</a><hr><h2>Publish approved post</h2><form method="post" action="/publish" enctype="multipart/form-data"><label>Caption<textarea name="text" maxlength="2800" rows="8" required></textarea></label><label>Optional product creative (PNG, JPEG or WebP up to 8MB)<input type="file" name="image" accept="image/png,image/jpeg,image/webp"></label><label><input type="checkbox" name="tagSelf" value="yes"> Tag my LinkedIn profile (test mention)</label><br><label><input type="checkbox" name="approve" value="yes" required> I reviewed and approve publishing this post publicly.</label><br><button ${connected?"":"disabled"}>Publish on LinkedIn</button></form><hr><small>Self-mention testing is available. Third-party customer mentions and automatic outreach are not implemented. Do not imply a brand endorsed a demo.</small><form method="post" action="/logout"><button>Log out</button></form>`)}
 if(path==="/publish"&&req.method==="POST"){if(!originOK(req))return html("Forbidden","Invalid origin",403);let a=await storage(env,"/account?includeToken=1");if(!a.connected||!a.token||a.expiresAt<=Date.now())return html("Reconnect required","<a href='/'>Connect LinkedIn</a>",401);
 let f=await req.formData(),caption=String(f.get("text")||"").trim();if(f.get("approve")!=="yes"||caption.length<1||caption.length>2800)return html("Invalid submission","Approval and 1–2800 characters required",400);
 let upload=f.get("image"),img=upload&&typeof upload==="object"&&upload.size?upload:null;
 if(img&&(!["image/png","image/jpeg","image/webp"].includes(img.type)||img.size>8*1024*1024))return html("Invalid image","PNG, JPEG or WebP up to 8MB only",400);
 if(f.get("tagSelf")==="yes"){if(!/^[A-Za-z0-9_-]+$/.test(a.sub)||/[\[\]\\\r\n]/.test(a.name||"")||!a.name)return html("Mention unavailable","Reconnect LinkedIn to verify your profile.",400);caption+="\n\n@["+a.name+"](urn:li:person:"+a.sub+")";}let id=await publish(caption,img,a,env.LINKEDIN_VERSION||"202611");return html("Post published",`<p>LinkedIn accepted the post: ${escapeHtml(id)}</p><p><a href="https://www.linkedin.com/feed/">Open LinkedIn feed</a></p><a href="/">Back</a>`)}
 return html("Not found","",404)
 }catch(error){console.error("PixelShine operation failed",String(error).slice(0,300));return html("Action failed","<p>Check Worker logs and LinkedIn before retrying. The post may already have been created.</p><a href='/'>Back</a>",502)}
}};
export class AgentStore{constructor(state){this.state=state}async fetch(req){let url=new URL(req.url),p=url.pathname;
 if(p==="/oauth/save"&&req.method==="POST"){const {key,value}=await req.json();await this.state.storage.put("oauth:"+key,value);return json({ok:true})}
 if(p==="/oauth/get"){const key="oauth:"+url.searchParams.get("key"),value=await this.state.storage.get(key);if(value&&value.expires<=Date.now()){await this.state.storage.delete(key);return json({value:null})}return json({value:value||null})}
 if(p==="/oauth/consume"&&req.method==="POST"){const x=await req.json();const ok=await this.state.storage.transaction(async tx=>{const key="oauth:"+x.key,v=await tx.get(key);if(!v||v.expires<=Date.now()||v.client_id!==x.client_id||v.redirect_uri!==x.redirect_uri||v.code_challenge!==x.challenge)return false;await tx.delete(key);return true});return json({ok})}
 if(p==="/account"){let a=await this.state.storage.get("owner")||{};return json({connected:!!a.token,sub:a.sub||null,name:a.name||null,expiresAt:a.expiresAt||0,...(url.searchParams.get("includeToken")==="1"?{token:a.token||null}:{})})}
 if(p==="/connect"&&req.method==="POST"){let a=await req.json(),existing=await this.state.storage.get("owner")||{};if(existing.sub&&existing.sub!==a.sub)return json({allowed:false});await this.state.storage.put("owner",a);return json({allowed:true})}
 if(p==="/rate"){let ip=url.searchParams.get("ip")||"unknown",x=await this.state.storage.get("tries:"+ip)||{count:0,until:Date.now()+3600000};return json({allowed:x.until<Date.now()||x.count<10})}
 if(p==="/fail"&&req.method==="POST"){let {ip}=await req.json(),key="tries:"+ip,x=await this.state.storage.get(key)||{count:0,until:Date.now()+3600000};if(x.until<Date.now())x={count:0,until:Date.now()+3600000};x.count++;await this.state.storage.put(key,x);return json({ok:true})}
 if(p==="/clear"&&req.method==="POST"){let {ip}=await req.json();await this.state.storage.delete("tries:"+ip);return json({ok:true})}
 return json({error:"Not found"},404)
}}
