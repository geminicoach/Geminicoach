/* Gemini Education — auth + Supabase client (classic script, NO ES modules).
   IMPORTANT: load the Supabase UMD bundle BEFORE this file:
     <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js"></script>
     <script src="auth.js"></script>
   The publishable key is safe in the browser; RLS enforces per-user access. */
(function () {
  var SUPABASE_URL = "https://btnqyetimebksqxxvqxl.supabase.co";
  var SUPABASE_KEY = "sb_publishable_hnDaEyTkttG2Q4yF_YmDpw_tWYcY7c4";

  if (!window.supabase || !window.supabase.createClient) {
    console.error("Supabase library failed to load before auth.js");
    window.GEM = { ready: false };
    return;
  }
  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }
  });

  // Comped-member allowlists, stored as SHA-256 hashes of the lowercased email
  // so the raw addresses are never exposed in this public file. To add a member,
  // SHA-256 their lowercased email and paste the digest into the right list.
  var CHARTER_H = [
    "1cf89b5580bb797d7df3306fd6c4758deb681258a8aa76eb1d9a46199e436e48",
    "19f0655fcee56f4ecf9c29ec9157920f23de66f7cbc56be3d3e16a9c3290b7dd",
    "07b58003e8c926843918b7fd757ffe4949328f666e014c4d4d6ab690c8bcee71",
    "a422092b49b68f0cba6f3bb7ddeebeb27bd69051e64d2b454a369cf2748bd884"
  ];
  var FLAGSHIP_H = [
    "88862c3edab57bad77801129c28d0f097975e92840f9c7b6bdb7429762171093",
    "6552605442351cc9325375864bc94bcb81d6b53c9988f6e6ef2ba77bef7a2aa3"
  ];
  // tester/admin bypass allowlist (SHA-256 of lowercased email), used to unlock
  // content and exams without a subscription. No raw emails in source.
  var BYPASS_H = [
    "1cf89b5580bb797d7df3306fd6c4758deb681258a8aa76eb1d9a46199e436e48",
    "a99ddecb8209521907dc723afbaf4355f6741fc04ece63f521e3d9e8c10549a0"
  ];

  // Minimal synchronous SHA-256 (ASCII input). Keeps compTier synchronous so
  // the rest of the access flow is unchanged.
  function sha256(ascii){
    function rr(value, amount){ return (value>>>amount) | (value<<(32-amount)); }
    var mathPow = Math.pow, maxWord = mathPow(2,32), result = '', words = [];
    var asciiBitLength = ascii.length*8;
    var hash = sha256.h = sha256.h || [];
    var k = sha256.k = sha256.k || [];
    var primeCounter = k.length;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++){
      if (!isComposite[candidate]){
        for (var i = 0; i < 313; i += candidate){ isComposite[i] = candidate; }
        hash[primeCounter] = (mathPow(candidate, .5)*maxWord)|0;
        k[primeCounter++] = (mathPow(candidate, 1/3)*maxWord)|0;
      }
    }
    ascii += '\x80';
    while (ascii.length%64 - 56) ascii += '\x00';
    for (var i = 0; i < ascii.length; i++){
      var j = ascii.charCodeAt(i);
      if (j>>8) return;
      words[i>>2] |= j << ((3 - i)%4)*8;
    }
    words[words.length] = ((asciiBitLength/maxWord)|0);
    words[words.length] = (asciiBitLength);
    for (var j = 0; j < words.length;){
      var w = words.slice(j, j += 16);
      var oldHash = hash;
      hash = hash.slice(0, 8);
      for (var i = 0; i < 64; i++){
        var w15 = w[i - 15], w2 = w[i - 2];
        var a = hash[0], e = hash[4];
        var temp1 = hash[7]
          + (rr(e,6) ^ rr(e,11) ^ rr(e,25))
          + ((e&hash[5])^((~e)&hash[6])) + k[i]
          + (w[i] = (i < 16) ? w[i] : (
              w[i-16]
              + (rr(w15,7) ^ rr(w15,18) ^ (w15>>>3))
              + w[i-7]
              + (rr(w2,17) ^ rr(w2,19) ^ (w2>>>10))
            )|0);
        var temp2 = (rr(a,2) ^ rr(a,13) ^ rr(a,22))
          + ((a&hash[1])^(a&hash[2])^(hash[1]&hash[2]));
        hash = [(temp1 + temp2)|0].concat(hash);
        hash[4] = (hash[4] + temp1)|0;
      }
      for (var i = 0; i < 8; i++){ hash[i] = (hash[i] + oldHash[i])|0; }
    }
    for (var i = 0; i < 8; i++){
      for (var j = 3; j + 1; j--){
        var b = (hash[i]>>(j*8))&255;
        result += ((b < 16) ? 0 : '') + b.toString(16);
      }
    }
    return result;
  }

  window.GEM = {
    ready: true,
    sb: sb,

    signUp: function (email, password, fullName) {
      return sb.auth.signUp({
        email: email, password: password,
        options: { data: { full_name: fullName || "" } }
      });
    },
    signIn: function (email, password) {
      return sb.auth.signInWithPassword({ email: email, password: password });
    },
    magicLink: function (email, redirectTo) {
      return sb.auth.signInWithOtp({ email: email, options: { emailRedirectTo: redirectTo } });
    },
    signOut: function () { return sb.auth.signOut(); },

    // resolves to the user object or null
    getUser: function () {
      return sb.auth.getUser().then(function (r) { return (r && r.data) ? r.data.user : null; })
        .catch(function () { return null; });
    },
    onChange: function (cb) { return sb.auth.onAuthStateChange(function (_e, s) { cb(s ? s.user : null); }); },

    // --- CE: exams + certificates (course_slug based; no FK to static catalog) ---
    _uid: function () { return sb.auth.getUser().then(function (r) { return (r && r.data && r.data.user) ? r.data.user.id : null; }); },

    recordExamAttempt: function (slug, score, passed, total, correct) {
      return this._uid().then(function (id) {
        if (!id) return { error: { message: "Not signed in" } };
        return sb.from("exam_attempts").insert({
          user_id: id, course_slug: slug, score: score, passed: !!passed,
          total_questions: total, correct_count: correct
        });
      });
    },
    // upsert a certificate (one per user+course). NOTE: hardening TODO — before public
    // CE launch, move issuance to an Edge Function that verifies a passing exam_attempt,
    // so a cert can't be created without actually passing.
    issueCertificate: function (cert) {
      return this._uid().then(function (id) {
        if (!id) return { error: { message: "Not signed in" } };
        cert.user_id = id;
        return sb.from("certificates").upsert(cert, { onConflict: "user_id,course_slug" }).select();
      });
    },
    getCertificate: function (slug) {
      return this._uid().then(function (id) {
        if (!id) return null;
        return sb.from("certificates").select("*").eq("user_id", id).eq("course_slug", slug)
          .maybeSingle().then(function (r) { return r.data; });
      });
    },
    listCertificates: function () {
      return this._uid().then(function (id) {
        if (!id) return [];
        return sb.from("certificates").select("*").eq("user_id", id)
          .order("issued_at", { ascending: false }).then(function (r) { return r.data || []; });
      });
    },
    // best exam score per course (read-only; returns [] if none/blocked)
    listExamAttempts: function () {
      return this._uid().then(function (id) {
        if (!id) return [];
        return sb.from("exam_attempts").select("course_slug,score,passed,created_at").eq("user_id", id)
          .then(function (r) { return r.data || []; }, function () { return []; });
      });
    },

    // current session access token (a real Supabase JWT) or null
    getAccessToken: function () {
      return sb.auth.getSession().then(function (r) {
        return (r && r.data && r.data.session) ? r.data.session.access_token : null;
      }).catch(function () { return null; });
    },

    // AI grader for free-response answers (and homework). Calls the grade-response
    // Edge Function, which compares the student answer to the model answer/key points
    // and returns { score:0-100, feedback, matched:[], missing:[] }.
    gradeResponse: function (payload) {
      return this.getAccessToken().then(function (tok) {
        return fetch(SUPABASE_URL + "/functions/v1/grade-response", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "apikey": SUPABASE_KEY,
            "Authorization": "Bearer " + (tok || SUPABASE_KEY)
          },
          body: JSON.stringify(payload || {})
        }).then(function (r) { return r.json(); });
      });
    },

    // fetch a course's exam questions WITHOUT answers (the server draws the set)
    getExam: function (slug) {
      return this.getAccessToken().then(function (tok) {
        return fetch(SUPABASE_URL + "/functions/v1/exam?slug=" + encodeURIComponent(slug), {
          headers: { "apikey": SUPABASE_KEY, "Authorization": "Bearer " + (tok || SUPABASE_KEY) }
        }).then(function (r) { return r.json(); });
      });
    },

    // submit answers; the SERVER grades them, records the attempt, and issues the
    // certificate on pass. The browser never sees the answer key or writes the tables.
    submitExam: function (slug, answers) {
      return this.getAccessToken().then(function (tok) {
        return fetch(SUPABASE_URL + "/functions/v1/exam", {
          method: "POST",
          headers: { "content-type": "application/json", "apikey": SUPABASE_KEY, "Authorization": "Bearer " + (tok || SUPABASE_KEY) },
          body: JSON.stringify({ slug: slug, answers: answers || [] })
        }).then(function (r) { return r.json(); });
      });
    },

    // ─── Subscription / access gate ──────────────────────────────────
    // Charter / flagship members: early sign-ups comped for life. Free access,
    // no Stripe row, shown a member label. Allowlists live above as SHA-256
    // hashes (CHARTER_H / FLAGSHIP_H), not raw emails.
    PAYMENT_LINK: "https://buy.stripe.com/4gM28sch5gBo7Z802c7bW02",

    // returns "charter" | "flagship" | null (both tiers get free access)
    compTier: function (email) {
      var h = sha256((email || "").trim().toLowerCase());
      if (CHARTER_H.indexOf(h) !== -1) return "charter";
      if (FLAGSHIP_H.indexOf(h) !== -1) return "flagship";
      return null;
    },
    isCharter: function (email) { return this.compTier(email) === "charter"; },
    isComp: function (email) { return this.compTier(email) !== null; },

    // tester/admin bypass allowlist (hashed), used by course.html + exam.html
    isBypass: function (email) {
      return BYPASS_H.indexOf(sha256((email || "").trim().toLowerCase())) !== -1;
    },

    // true if the signed-in user has an active/trialing Stripe subscription
    hasActiveSubscription: function () {
      return sb.rpc("has_active_subscription").then(
        function (r) { return !!(r && r.data === true); },
        function () { return false; }
      );
    },

    // caller's 1-based registration number (1 = first account ever). null if signed out.
    foundingNumber: function () {
      return sb.rpc("founding_number").then(
        function (r) { return (r && typeof r.data === "number") ? r.data : null; },
        function () { return null; }
      );
    },

    // resolves to { signedIn, email, isComp, isSub, ok } — ok = may open paid content
    access: function () {
      var self = this;
      return this.getUser().then(function (user) {
        if (!user) return { signedIn: false, email: null, isComp: false, tier: null, isSub: false, ok: false };
        var email = (user.email || "").toLowerCase();
        var tier = self.compTier(email);
        if (tier) return { signedIn: true, email: email, isComp: true, tier: tier, isSub: false, ok: true };
        return self.hasActiveSubscription().then(function (isSub) {
          return { signedIn: true, email: email, isComp: false, tier: null, isSub: isSub, ok: isSub };
        });
      });
    },

    // send the signed-in user to Stripe Checkout ($50/mo); attaches their Supabase
    // user id as client_reference_id so the webhook links the sub to the account.
    startCheckout: function () {
      var self = this;
      return this.getUser().then(function (user) {
        if (!user) { location.href = "login.html"; return; }
        var url = new URL(self.PAYMENT_LINK);
        url.searchParams.set("client_reference_id", user.id);
        if (user.email) url.searchParams.set("prefilled_email", user.email);
        location.href = url.toString();
      });
    }
  };
})();
