// ضع بيانات مشروع Supabase في المتغيرين أدناه بعد إنشاء مشروع مجاني.
const SUPABASE_URL = "https://nsrjgpbxmnqyxgcirzst.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_1gbxoGKujeZW3r-McR67Qg_zjRwQive";
const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("YOUR_") && !SUPABASE_ANON_KEY.includes("YOUR_");
const db = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const $ = id => document.getElementById(id);
let currentUser = null, activeConversation = null, messageChannel = null, messagePollTimer = null;

function notice(text){ $('authMessage').textContent=text; }
function showApp(user){
  currentUser=user; $('authView').classList.add('hidden'); $('chatView').classList.remove('hidden'); $('logoutBtn').classList.remove('hidden');
  $('currentEmail').textContent=user.email; loadChats();
}
async function auth(action){
  if(!db){notice('يلزم إعداد Supabase أولاً. راجع ملف README_AR.md.');return;}
  const email=$('email').value.trim(), password=$('password').value;
  if(!email||!password){notice('أدخل البريد الإلكتروني وكلمة المرور.');return;}
  notice('جارٍ التنفيذ...');
  const result= action==='signup' ? await db.auth.signUp({email,password}) : await db.auth.signInWithPassword({email,password});
  if(result.error){notice(result.error.message);return;}
  if(action==='signup' && !result.data.session){notice('تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيده ثم سجّل الدخول.');return;}
  notice('تم تسجيل الدخول.'); showApp(result.data.user);
}
$('authForm').addEventListener('submit',e=>{e.preventDefault();auth('login')});
$('signupBtn').addEventListener('click',()=>auth('signup'));
$('logoutBtn').addEventListener('click',async()=>{if(db)await db.auth.signOut();location.reload()});

async function loadChats(){
  if(!db)return;
  const {data,error}=await db.from('conversation_members').select('conversation_id, conversations(id, created_at)').eq('user_id',currentUser.id);
  if(error){$('chatList').innerHTML='<p class="muted">تعذر تحميل المحادثات.</p>';return;}
  $('chatList').innerHTML='';
  for(const row of (data||[])){const item=document.createElement('div');item.className='chat-item';item.innerHTML='<span class="avatar">💬</span><span>محادثة '+row.conversation_id.slice(0,7)+'</span>';item.onclick=()=>openChat(row.conversation_id);$('chatList').appendChild(item);}
  if(!data?.length)$('chatList').innerHTML='<p class="muted">ابحث عن مستخدم لبدء أول محادثة.</p>';
}
$('searchBtn').addEventListener('click',async()=>{
  if(!db){notice('يلزم إعداد Supabase أولاً.');return;}
  const term=$('userSearch').value.trim().toLowerCase();if(!term)return;
  const {data,error}=await db.from('profiles').select('id,email').ilike('email',`%${term}%`).neq('id',currentUser.id).limit(10);
  $('searchResults').innerHTML='';if(error){$('searchResults').textContent=error.message;return;}
  (data||[]).forEach(u=>{const el=document.createElement('div');el.className='result-item';const name=document.createElement('span');name.textContent=u.email;const btn=document.createElement('button');btn.className='primary small';btn.textContent='مراسلة';btn.onclick=()=>startChat(u.id);el.append(name,btn);$('searchResults').appendChild(el);});
  if(!data?.length)$('searchResults').textContent='لم يتم العثور على مستخدم.';
});
async function startChat(otherId){
  const {data:existing}=await db.from('conversation_members').select('conversation_id').eq('user_id',currentUser.id);
  for(const row of existing||[]){const {data:members}=await db.from('conversation_members').select('user_id').eq('conversation_id',row.conversation_id);if(members?.some(m=>m.user_id===otherId)){openChat(row.conversation_id);return;}}
  const {data:conv,error}=await db.from('conversations').insert({created_by:currentUser.id}).select().single();
  if(error){alert(error.message);return;}
  const {error:memberError}=await db.from('conversation_members').insert([{conversation_id:conv.id,user_id:currentUser.id},{conversation_id:conv.id,user_id:otherId}]);
  if(memberError){alert(memberError.message);return;}await loadChats();openChat(conv.id);
}
async function openChat(id){
  activeConversation=id;
  $('emptyState').classList.add('hidden');
  $('activeChat').classList.remove('hidden');
  $('chatTitle').textContent='محادثة جديدة';
  $('messages').innerHTML='';
  await loadMessages();
  if(messagePollTimer) clearInterval(messagePollTimer);
  if(messageChannel) await db.removeChannel(messageChannel);
  // Realtime للتحديث الفوري، مع polling احتياطي إذا انقطع اتصال Realtime.
  messageChannel=db.channel('messages-'+id+'-'+Date.now())
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'conversation_id=eq.'+id},payload=>{
      if(activeConversation===id) renderMessage(payload.new);
    })
    .subscribe();
  messagePollTimer=setInterval(()=>{
    if(activeConversation===id && document.visibilityState!=='hidden') loadMessages();
  },3000);
}
async function loadMessages(){
  const conversationId=activeConversation;
  if(!conversationId || !db) return;
  const {data,error}=await db.from('messages').select('*').eq('conversation_id',conversationId).order('created_at',{ascending:true});
  if(activeConversation!==conversationId) return;
  if(error){
    console.error('تعذر تحديث الرسائل:',error);
    return;
  }
  // لا نمسح القائمة عند كل تحديث؛ نضيف الرسائل الجديدة فقط ونتجنب التكرار.
  (data||[]).forEach(renderMessage);
}
function renderMessage(m){
  if(!m || !m.id || document.querySelector(`[data-message-id="${m.id}"]`))return;
  const el=document.createElement('div');el.className='bubble'+(m.sender_id===currentUser.id?' mine':'');el.dataset.messageId=m.id;
  const body=document.createElement('span');body.textContent=m.body;const time=document.createElement('time');time.textContent=new Date(m.created_at).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'});el.append(body,time);$('messages').appendChild(el);$('messages').scrollTop=$('messages').scrollHeight;
}
$('sendForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const input=$('messageInput');
  const body=input.value.trim();
  if(!body||!activeConversation||!db)return;
  const conversationId=activeConversation;
  const sendButton=$('sendForm').querySelector('button[type=submit],button');
  if(sendButton) sendButton.disabled=true;
  try {
    const {data,error}=await db.from('messages')
      .insert({conversation_id:conversationId,sender_id:currentUser.id,body})
      .select('*').single();
    if(error) throw error;
    if(activeConversation===conversationId) renderMessage(data);
    input.value='';
    input.focus();
    // تحقق إضافي من وصول السجل من قاعدة البيانات.
    await loadMessages();
  } catch(error) {
    console.error('تعذر إرسال الرسالة:',error);
    alert('تعذر إرسال الرسالة: '+(error.message||'حدث خطأ غير معروف'));
  } finally {
    if(sendButton) sendButton.disabled=false;
  }
});
$('backBtn').addEventListener('click',()=>{if(messagePollTimer)clearInterval(messagePollTimer);messagePollTimer=null;if(messageChannel&&db){db.removeChannel(messageChannel);messageChannel=null;}$('activeChat').classList.add('hidden');$('emptyState').classList.remove('hidden')});

(async()=>{
  if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
  if(!db){notice('أضف بيانات Supabase لتفعيل الحسابات والمحادثات الحقيقية.');return;}
  const {data}=await db.auth.getSession();if(data.session)showApp(data.session.user);
  db.auth.onAuthStateChange((_event,session)=>{if(session&&!currentUser)showApp(session.user)});
})();
