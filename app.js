const SUPABASE_URL = "https://nsrjgpbxmnqyxgcirzst.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_1gbxoGKujeZW3r-McR67Qg_zjRwQive";

const RECOVERY_REDIRECT = "https://techno-chat.tiknot934.workers.dev/";

const configured =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_ANON_KEY.includes("YOUR_");

const db = configured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const $ = id => document.getElementById(id);

let currentUser = null;
let activeConversation = null;
let messageChannel = null;
let messagePollTimer = null;

function notice(text) {
  $("authMessage").textContent = text;
}

function recoveryNotice(text) {
  $("recoveryMessage").textContent = text;
}

function showRecovery() {
  $("authView").classList.add("hidden");
  $("chatView").classList.add("hidden");
  $("recoveryView").classList.remove("hidden");
  $("logoutBtn").classList.add("hidden");
}

function showLogin(message = "") {
  $("recoveryView").classList.add("hidden");
  $("chatView").classList.add("hidden");
  $("authView").classList.remove("hidden");
  $("logoutBtn").classList.add("hidden");

  if (message) notice(message);
}

function showApp(user) {
  currentUser = user;
  $("recoveryView").classList.add("hidden");
  $("authView").classList.add("hidden");
  $("chatView").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");

  $("currentEmail").textContent = user.email;
  loadChats();
}

async function auth(action) {
  if (!db) {
    notice("تعذر الاتصال بالخادم.");
    return;
  }

  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || !password) {
    notice("أدخل البريد الإلكتروني وكلمة المرور.");
    return;
  }

  notice("جارٍ التنفيذ...");

  const result = action === "signup"
    ? await db.auth.signUp({ email, password })
    : await db.auth.signInWithPassword({ email, password });

  if (result.error) {
    notice(result.error.message);
    return;
  }

  if (action === "signup" && !result.data.session) {
    notice("تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيده.");
    return;
  }

  notice("تم تسجيل الدخول.");
  showApp(result.data.user);
}

// تسجيل الدخول وإنشاء الحساب
$("authForm").addEventListener("submit", e => {
  e.preventDefault();
  auth("login");
});

$("signupBtn").addEventListener("click", () => auth("signup"));

// إرسال رابط استعادة كلمة المرور
$("forgotPasswordBtn").addEventListener("click", async () => {
  if (!db) {
    notice("تعذر الاتصال بالخادم.");
    return;
  }

  const email = $("email").value.trim();

  if (!email) {
    notice("اكتب بريدك الإلكتروني أولاً.");
    $("email").focus();
    return;
  }

  notice("جارٍ إرسال رابط الاستعادة...");

  const { error } = await db.auth.resetPasswordForEmail(email, {
    redirectTo: RECOVERY_REDIRECT
  });

  if (error) {
    notice("تعذر إرسال الرابط: " + error.message);
    return;
  }

  notice("إذا كان البريد مسجلاً، ستصلك رسالة لاستعادة كلمة المرور.");
});

// حفظ كلمة المرور الجديدة
$("recoveryForm").addEventListener("submit", async e => {
  e.preventDefault();

  const password = $("newPassword").value;
  const confirm = $("confirmPassword").value;

  if (password.length < 6) {
    recoveryNotice("كلمة المرور يجب ألا تقل عن 6 أحرف.");
    return;
  }

  if (password !== confirm) {
    recoveryNotice("كلمتا المرور غير متطابقتين.");
    return;
  }

  recoveryNotice("جارٍ حفظ كلمة المرور...");

  const { error } = await db.auth.updateUser({
    password: password
  });

  if (error) {
    recoveryNotice("تعذر تغيير كلمة المرور: " + error.message);
    return;
  }

  await db.auth.signOut();

  $("recoveryForm").reset();
  $("authForm").reset();

  showLogin("تم تغيير كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.");
});

// تسجيل الخروج
$("logoutBtn").addEventListener("click", async () => {
  if (db) await db.auth.signOut();
  location.reload();
});

// تحميل المحادثات
async function loadChats() {
  if (!db || !currentUser) return;

  const { data, error } = await db
    .from("conversation_members")
    .select("conversation_id, conversations(id, created_at)")
    .eq("user_id", currentUser.id);

  if (error) {
    $("chatList").textContent = "تعذر تحميل المحادثات.";
    return;
  }

  $("chatList").innerHTML = "";

  for (const row of (data || [])) {
    const item = document.createElement("div");
    item.className = "chat-item";
    item.textContent = "💬 محادثة " + row.conversation_id.slice(0, 7);
    item.onclick = () => openChat(row.conversation_id);
    $("chatList").appendChild(item);
  }

  if (!data?.length) {
    $("chatList").innerHTML =
      '<p class="muted">ابحث عن مستخدم لبدء أول محادثة.</p>';
  }
}

// البحث عن المستخدمين
$("searchBtn").addEventListener("click", async () => {
  if (!db || !currentUser) return;

  const term = $("userSearch").value.trim().toLowerCase();
  if (!term) return;

  const { data, error } = await db
    .from("profiles")
    .select("id,email")
    .ilike("email", `%${term}%`)
    .neq("id", currentUser.id)
    .limit(10);

  $("searchResults").innerHTML = "";

  if (error) {
    $("searchResults").textContent = error.message;
    return;
  }

  (data || []).forEach(user => {
    const el = document.createElement("div");
    el.className = "result-item";

    const name = document.createElement("span");
    name.textContent = user.email;

    const btn = document.createElement("button");
    btn.className = "primary small";
    btn.textContent = "مراسلة";
    btn.onclick = () => startChat(user.id);

    el.append(name, btn);
    $("searchResults").appendChild(el);
  });

  if (!data?.length) {
    $("searchResults").textContent = "لم يتم العثور على مستخدم.";
  }
});

// بدء محادثة
async function startChat(otherId) {
  const { data: existing } = await db
    .from("conversation_members")
    .select("conversation_id")
    .eq("user_id", currentUser.id);

  for (const row of existing || []) {
    const { data: members } = await db
      .from("conversation_members")
      .select("user_id")
      .eq("conversation_id", row.conversation_id);

    if (members?.some(member => member.user_id === otherId)) {
      openChat(row.conversation_id);
      return;
    }
  }

  const { data: conv, error } = await db
    .from("conversations")
    .insert({ created_by: currentUser.id })
    .select()
    .single();

  if (error) {
    alert(error.message);
    return;
  }

  const { error: memberError } = await db
    .from("conversation_members")
    .insert([
      { conversation_id: conv.id, user_id: currentUser.id },
      { conversation_id: conv.id, user_id: otherId }
    ]);

  if (memberError) {
    alert(memberError.message);
    return;
  }

  await loadChats();
  openChat(conv.id);
}

// فتح المحادثة
async function openChat(id) {
  activeConversation = id;

  $("emptyState").classList.add("hidden");
  $("activeChat").classList.remove("hidden");
  $("chatTitle").textContent = "محادثة جديدة";
  $("messages").innerHTML = "";

  await loadMessages();

  if (messagePollTimer) clearInterval(messagePollTimer);

  if (messageChannel) {
    await db.removeChannel(messageChannel);
  }

  messageChannel = db
    .channel("messages-" + id + "-" + Date.now())
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: "conversation_id=eq." + id
      },
      payload => {
        if (activeConversation === id) renderMessage(payload.new);
      }
    )
    .subscribe();

  messagePollTimer = setInterval(() => {
    if (
      activeConversation === id &&
      document.visibilityState !== "hidden"
    ) {
      loadMessages();
    }
  }, 3000);
}

// تحميل الرسائل
async function loadMessages() {
  const conversationId = activeConversation;

  if (!conversationId || !db) return;

  const { data, error } = await db
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  if (activeConversation !== conversationId) return;

  if (error) {
    console.error(error);
    return;
  }

  (data || []).forEach(renderMessage);
}

// عرض الرسائل
function renderMessage(message) {
  if (
    !message ||
    !message.id ||
    document.querySelector(`[data-message-id="${message.id}"]`)
  ) return;

  const el = document.createElement("div");
  el.className = "bubble" +
    (message.sender_id === currentUser.id ? " mine" : "");

  el.dataset.messageId = message.id;

  const body = document.createElement("span");
  body.textContent = message.body;

  const time = document.createElement("time");
  time.textContent = new Date(message.created_at)
    .toLocaleTimeString("ar-EG", {
      hour: "2-digit",
      minute: "2-digit"
    });

  el.append(body, time);
  $("messages").appendChild(el);
  $("messages").scrollTop = $("messages").scrollHeight;
}

// إرسال الرسائل
$("sendForm").addEventListener("submit", async e => {
  e.preventDefault();

  const input = $("messageInput");
  const body = input.value.trim();

  if (!body || !activeConversation || !db) return;

  const conversationId = activeConversation;
  const sendButton = $("sendForm").querySelector("button");

  if (sendButton) sendButton.disabled = true;

  try {
    const { data, error } = await db
      .from("messages")
      .insert({
        conversation_id: conversationId,
        sender_id: currentUser.id,
        body
      })
      .select("*")
      .single();

    if (error) throw error;

    if (activeConversation === conversationId) {
      renderMessage(data);
    }

    input.value = "";
    input.focus();

    await loadMessages();

  } catch (error) {
    alert("تعذر إرسال الرسالة: " + error.message);
  } finally {
    if (sendButton) sendButton.disabled = false;
  }
});

// زر الرجوع
$("backBtn").addEventListener("click", () => {
  if (messagePollTimer) clearInterval(messagePollTimer);
  messagePollTimer = null;

  if (messageChannel && db) {
    db.removeChannel(messageChannel);
    messageChannel = null;
  }

  $("activeChat").classList.add("hidden");
  $("emptyState").classList.remove("hidden");
});

// تهيئة التطبيق ومراقبة استعادة كلمة المرور
(async () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  if (!db) {
    notice("تعذر إعداد الاتصال بالخادم.");
    return;
  }

  db.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      showRecovery();
      return;
    }

    if (session && !currentUser) {
      showApp(session.user);
    }
  });

  const { data } = await db.auth.getSession();

  if (data.session && !currentUser) {
    showApp(data.session.user);
  }
})();
