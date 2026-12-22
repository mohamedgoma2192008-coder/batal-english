# بطل الإنجليزي 🏆

لعبة إنجليزي لتالتة ثانوي + إنجليزي عام: تحديات مع صحابك، لوحة صدارة،
واشتراك شهري 100 جنيه بيتفعّل بكود بعد الدفع فودافون كاش.

الموقع شغال كله على Netlify مجاناً:

- الفرونت: `index.html` + `app.js` + `styles.css` + `data.js`
- الباك إند: فانكشن واحدة `netlify/functions/api.mjs` والفرونت بيكلمها على `/api`
- التخزين: Netlify Blobs (حسابات، تقدم، أكواد، طلبات دفع، نتائج) — من غير أي قاعدة بيانات خارجية

---

## النشر على Netlify (اختار طريقة واحدة)

> ⚠️ **متستخدمش السحب والإفلات (Netlify Drop) للمجلد ده.**
> السحب والإفلات بينشر الملفات الثابتة بس ومش بيثبّت مكتبة `@netlify/blobs`،
> فالباك إند هيقع على تخزين مؤقت والبيانات هتضيع.
> استخدم GitHub أو Netlify CLI زي تحت — الاتنين بيثبّتوا المكتبات صح.

### الطريقة الأولى: GitHub (الأسهل على المدى الطويل)

1. اعمل حساب على [netlify.com](https://www.netlify.com) (سجّل بحساب GitHub على طول).
2. ارفع مجلد المشروع ده كله على ريبو جديد في GitHub
   (من صفحة GitHub: **New repository** ← وبعدين **uploading an existing file** وارفع الملفات،
   أو بـ git لو متعود عليه). اتأكد إن `netlify.toml` و `package.json` ومجلد `netlify` اترفعوا مع الباقي.
3. في Netlify: **Add new site ← Import an existing project ← GitHub** واختار الريبو.
4. إعدادات البناء سيبها زي ما هي (Netlify هيقرا `netlify.toml` لوحده:
   النشر من المجلد نفسه والفانكشنز من `netlify/functions`). دوس **Deploy**.
5. بعد كده كل ما تعدّل وترفع على GitHub، الموقع هيتحدث لوحده.

### الطريقة التانية: Netlify CLI (من جهازك)

1. اعمل حساب على [netlify.com](https://www.netlify.com).
2. ثبّت Node.js من [nodejs.org](https://nodejs.org) لو مش عندك.
3. افتح التيرمينال جوه مجلد المشروع ونفّذ:

   ```bash
   npm install
   npm install -g netlify-cli
   netlify login
   netlify init
   netlify deploy --prod
   ```

   `netlify init` هيسألك: اختار **Create & configure a new site** وكمل بالإعدادات الافتراضية.

### تظبيط اسم الموقع

من لوحة Netlify: **Site configuration ← General ← Site details ← Change site name**
واكتب `batal-english` — كده الموقع يبقى:

**https://batal-english.netlify.app**

(لو الاسم متاخد جرّب `batal-english-eg` أو أي اسم قريب.)

### تظبيط مفتاح الأدمن ADMIN_KEY (خطوة إجبارية)

ده الباسورد اللي هتفتح بيه لوحة الأدمن، ومن غيره اللوحة مش هتشتغل أصلاً.

1. من لوحة Netlify: **Site configuration ← Environment variables ← Add a variable**
2. الـ Key: `ADMIN_KEY` — والـ Value: باسورد طويل من عندك محدش يعرفه (متشاركهوش مع أي حد).
3. احفظ، وبعدين اعمل **Deploys ← Trigger deploy ← Deploy site** عشان يتفعّل.

أو من الـ CLI: `netlify env:set ADMIN_KEY "الباسورد-بتاعك"` وبعدين `netlify deploy --prod`.

---

## إزاي الأدمن بيشتغل (انت يا صاحب الموقع)

1. الطالب بيحوّل **100 جنيه فودافون كاش على 01013863682**،
   وبعدين يملأ نموذج الدفع في الموقع (اسمه + رقم موبايله + سكرين شوت التحويل لو حابب).
2. انت افتح الموقع وادخل **لوحة الأدمن** واكتب الـ `ADMIN_KEY` اللي ظبطته.
3. هتشوف طلبات الدفع اللي وصلت. اتأكد إن التحويل وصلك فعلاً على محفظتك
   (راجع رسالة/تطبيق فودافون كاش — متعتمدش على السكرين شوت لوحدها).
4. دوس **توليد كود** جنب الطلب، هيطلعلك كود شكله `BTL-XXXX-XXXX`.
5. ابعت الكود للطالب **واتساب** على الرقم اللي سجّله في الطلب.
6. الطالب يسجّل دخول في الموقع ويدخل الكود — الاشتراك يتفعّل **30 يوم** من لحظة التفعيل
   (ولو عنده اشتراك شغال، الـ 30 يوم بيتزودوا على اللي باقي).
   الكود بيشتغل **مرة واحدة بس**، فمفيش مشاركة أكواد.

**طالب نسي كلمة السر؟** من لوحة الأدمن ولّد له **كود استرجاع** بإيميله وابعهوله واتساب،
هو يدخله مع كلمة سر جديدة. الكود صالح 24 ساعة وبيشتغل مرة واحدة.

---

## الـ API باختصار (للمطور)

كل حاجة على `POST /api` بـ JSON فيه `action`، و`GET /api?action=...` للقراية:

| action | بيحتاج تسجيل دخول | بيعمل إيه |
|---|---|---|
| `signup` | لا | حساب جديد `{name,email,phone,password,guestProgress?}` ويرجع `{token,user,progress}` |
| `login` | لا | `{email,password,remember}` — الجلسة 30 يوم لو remember وإلا يوم واحد |
| `logout` / `me` | أيوه | إنهاء الجلسة / بياناتي وتقدمي (توكن `Authorization: Bearer ...`) |
| `saveProgress` | أيوه | حفظ تقدم اللعبة `{progress}` |
| `submitPayment` | اختياري | طلب دفع `{name,phone,screenshotDataUrl?}` (صورة صغيرة بس) |
| `redeemCode` | أيوه | تفعيل كود الاشتراك `{code}` — 30 يوم |
| `submitScore` | أيوه | `{kind: curriculum\|general\|mixed, score}` — بيحتفظ بأحسن نتيجة |
| `leaderboard` | لا | `{kind}` — أحسن 10 أسماء ونتائج |
| `adminListPayments` | أدمن | طلبات الدفع (`{adminKey}`) |
| `adminGenerateCode` | أدمن | توليد كود تفعيل `{adminKey, paymentId?}` |
| `adminResetCode` | أدمن | كود استرجاع كلمة سر `{adminKey, email}` |
| `resetPassword` | لا | `{email, code, newPassword}` |

الأمان: كلمات السر متخزنة مشفّرة بـ scrypt + salt، والأكواد والتوكنز متخزنة
بـ hash بس (الكود الأصلي بيظهر مرة واحدة وقت التوليد)، ومفيش أي باسورد صريح في التخزين.

### تست محلي من غير Netlify

```bash
LOCAL_DATA_FILE=/tmp/batal-test.json node -e "
import('./netlify/functions/api.mjs').then(async ({handler}) => {
  const call = async (body) => JSON.parse((await handler({
    httpMethod: 'POST', headers: {}, body: JSON.stringify(body),
  })).body);
  console.log(await call({action:'signup', name:'Test', email:'t@t.com', phone:'01012345678', password:'123456'}));
});"
```

أو شغّل `netlify dev` وده هيشغّل الموقع والفانكشن والـ Blobs محلياً زي الحقيقي.

---

## حدود لازم تبقى عارفها

- **الدفع يدوي بالكامل:** مفيش بوابة دفع — انت اللي بتتأكد من التحويل وتبعت الكود واتساب.
  ده مقصود عشان مفيش رسوم ولا حساب تاجر، بس بيحتاج منك متابعة.
- **مفيش تأكيد إيميل ولا استرجاع ذاتي لكلمة السر:** الاسترجاع بيتم بكود منك انت.
- **السكرين شوت لازم تكون صغيرة** (حوالي 500KB بالكتير) — الفرونت بيصغّرها قبل ما يبعتها.
- **لوحة الصدارة** بتتحسب من كل الحسابات كل مرة؛ ممتازة لحد آلاف المستخدمين،
  ولو العدد كبر قوي هنحتاج ننقل لقاعدة بيانات حقيقية.
- **الخطة المجانية في Netlify** ليها حدود شهرية (باندويدث وتشغيل فانكشنز وBlobs)
  تكفي بداية المشروع بمرتاح، وراقب الاستهلاك من لوحة Netlify لو المستخدمين كتروا.
- **حافظ على `ADMIN_KEY`:** اللي معاه المفتاح يقدر يولّد أكواد ببلاش ويشوف طلبات الدفع.
  لو شكيت إنه اتسرب، غيّره من Environment variables واعمل deploy تاني.
- البيانات كلها في Netlify Blobs على حسابك — لو نقلت الموقع لحساب تاني،
  البيانات مش هتتنقل لوحدها.
