// ============================================================
// إعدادات Firebase — لازم تستبدل القيم دي ببيانات مشروعك أنت
// ============================================================
// إزاي تجيبها:
// 1. روح https://console.firebase.google.com وسجل دخول بحساب Google
// 2. اعمل "Add project" وسمّي المشروع (مثلاً attendance-app)
// 3. من القائمة الجانبية، افتح "Build" -> "Realtime Database" -> "Create Database"
//    اختار "Start in test mode" (تقدر تظبط الصلاحيات بعدين)
// 4. من الصفحة الرئيسية للمشروع، دوس على أيقونة الويب </> عشان تسجل تطبيق ويب جديد
// 5. هيديك كائن (object) فيه القيم دي بالظبط — انسخه وحطه هنا مكان القيم اللي تحت
// ============================================================

export const firebaseConfig = {
  apiKey: "AIzaSyCwfxL9AA9srDCypy3-B04MdiLMaXdMZzs",
  authDomain: "attendance-app-465ae.firebaseapp.com",
  databaseURL: "https://attendance-app-465ae-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "attendance-app-465ae",
  storageBucket: "attendance-app-465ae.firebasestorage.app",
  messagingSenderId: "172253057922",
  appId: "1:172253057922:web:7039e43022b7f4444e359b",
};
