// js/i18n.js — English ⇄ Urdu translation with persistence
const STORAGE_KEY = 'merakhana_lang';
const FONT_ID = 'i18n-urdu-font';
const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;500;600;700&display=swap';

const TITLES = {
  'MeraKhana AI — AI Food Scanner & Nutrition Tracker': 'میرا کھانا AI — AI فوڈ اسکینر اور نیوٹریشن ٹریکر',
  'Dashboard — MeraKhana AI': 'ڈیش بورڈ — میرا کھانا AI',
  'Scan Food — MeraKhana AI': 'کھانا اسکین کریں — میرا کھانا AI',
  'Food Results — MeraKhana AI': 'کھانے کے نتائج — میرا کھانا AI',
  'Food Diary — MeraKhana AI': 'فوڈ ڈائری — میرا کھانا AI',
  'History — MeraKhana AI': 'تاریخ — میرا کھانا AI',
  'Profile — MeraKhana AI': 'پروفائل — میرا کھانا AI',
  'Settings — MeraKhana AI': 'ترتیبات — میرا کھانا AI',
  'Log in — MeraKhana AI': 'لاگ ان — میرا کھانا AI',
  'Create account — MeraKhana AI': 'اکاؤنٹ بنائیں — میرا کھانا AI',
  'Pricing - MeraKhana AI': 'قیمتیں - میرا کھانا AI',
  'Admin - MeraKhana AI': 'ایڈمن - میرا کھانا AI',
  'Affiliate Dashboard - MeraKhana AI': 'ایفیلی ایٹ ڈیش بورڈ - میرا کھانا AI',
  'Wallet - MeraKhana AI': 'والیٹ - میرا کھانا AI',
  'Affiliate - MeraKhana AI': 'افیلی ایٹ - میرا کھانا AI'
};

const DICT = {
  // Navigation / app chrome
  "Home": "ہوم",
  "Dashboard": "ڈیش بورڈ",
  "Scan Food": "کھانا اسکین کریں",
  "Scan food": "کھانا اسکین کریں",
  "Food Diary": "فوڈ ڈائری",
  "Food diary": "فوڈ ڈائری",
  "History": "تاریخ",
  "Plans": "پلانز",
  "Affiliate": "افیلی ایٹ",
  "Admin": "ایڈمن",
  "Profile": "پروفائل",
  "Settings": "ترتیبات",
  "Pricing": "قیمتیں",
  "Log in": "لاگ ان",
  "Log out": "لاگ آؤٹ",
  "Get started": "شروع کریں",
  "Main": "مرکزی",
  "Account": "اکاؤنٹ",
  "Product": "پروڈکٹ",
  "Note": "نوٹ",
  "Search": "تلاش",
  "Store": "اسٹور",
  "User": "صارف",
  "View all": "سب دیکھیں",
  "View history": "تاریخ دیکھیں",
  "Back to home": "گھر واپس جائیں",
  "Open diary": "ڈائری کھولیں",
  "Go to diary": "ڈائری پر جائیں",
  "Loading...": "لوڈ ہو رہا ہے...",

  // Landing
  "Food-only AI nutrition scanner": "صرف کھانے کے لیے AI نیوٹریشن اسکینر",
  "Know what’s on your plate.": "جانیں آپ کی پلیٹ میں کیا ہے۔",
  "In seconds.": "سیکنڈوں میں۔",
  "Snap a photo of your meal and get an estimated nutrition breakdown. Track your daily food intake with a clean, private diary built for real life — including Pakistani and international foods.": "اپنے کھانے کی تصویر لیں اور اندازاً نیوٹریشن کی تفصیل حاصل کریں۔ روزمرہ کھانے کی مقدار کو ایک صاف اور نجی ڈائری میں ٹریک کریں — پاکستانی اور بین الاقوامی کھانوں سمیت۔",
  "Start scanning food": "کھانا اسکین کرنا شروع کریں",
  "See how it works": "دیکھیں یہ کیسے کام کرتا ہے",
  "Free to start · No card required · Clear estimates, never hidden guesses": "مفت آغاز · کارڈ کی ضرورت نہیں · واضح اندازے، کوئی چھپا اندازہ نہیں",
  "Food-only analysis": "صرف کھانے کا تجزیہ",
  "Your data stays private": "آپ کا ڈیٹا نجی رہتا ہے",
  "Estimates, clearly labelled": "اندازے، واضح طور پر ظاہر",
  "Made for Pakistan": "پاکستان کے لیے بنایا گیا",
  "Food identified": "کھانا شناخت ہو گیا",
  "Chicken Biryani · 82% confidence": "چکن بریانی · 82% اعتماد",
  "Nutrition estimate ready": "نیوٹریشن اندازہ تیار ہے",
  "~350 g serving": "~350 گرام سرونگ",
  "Estimated nutrition": "اندازاً نیوٹریشن",
  "Chicken Biryani": "چکن بریانی",
  "1 photo": "1 تصویر",
  "Full meal estimate": "مکمل کھانے کا اندازہ",
  "g & ml": "گرام اور ملی لیٹر",
  "Grams or liquid portions": "گرام یا مائع مقدار",
  "USDA-backed": "USDA سے تصدیق شدہ",
  "Transparent nutrition source": "شفاف نیوٹریشن ذریعہ",
  "From PKR 49": "PKR 49 سے شروع",
  "Weekly plans in local wallets": "مقامی والٹس میں ہفتہ وار پلانز",
  "Powered by trusted tools": "قابل اعتماد ٹولز سے تقویت یافتہ",
  "Features": "خصوصیات",
  "Everything you need to track meals": "کھانا ٹریک کرنے کے لیے ہر ضروری چیز",
  "A focused food scanner with practical nutrition tracking. No clutter, no unrelated scans — just food.": "ایک مرکوز فوڈ اسکینر اور عملی نیوٹریشن ٹریکنگ۔ کوئی بے مقصد چیز نہیں، صرف کھانا۔",
  "AI food recognition": "AI فوڈ شناخت",
  "Take a photo or upload an image. The AI identifies the food, estimates portion size, and flags uncertainty so you stay in control.": "تصویر لیں یا اپ لوڈ کریں۔ AI کھانا شناخت کرتا ہے، مقدار کا اندازہ لگاتا ہے اور غیر یقینی واضح کرتا ہے تاکہ آپ کنٹرول میں رہیں۔",
  "Camera or upload": "کیمرہ یا اپ لوڈ",
  "Nutrition estimates": "نیوٹریشن اندازے",
  "Get calories, macros, and key nutrients from USDA FoodData Central. Values are calculated from your confirmed serving size and clearly labelled as estimates.": "USDA FoodData Central سے کیلوریز، میکروز اور اہم غذائی اجزاء حاصل کریں۔ اقدار آپ کی تصدیق شدہ سرونگ کے مطابق ہوتی ہیں اور اندازے کے طور پر واضح ہیں۔",
  "USDA + fallback data": "USDA + متبادل ڈیٹا",
  "Daily food diary": "روزانہ فوڈ ڈائری",
  "Save meals to breakfast, lunch, dinner, or snacks. Review your day, edit portions, and track your history over time.": "کھانے ناشتے، دوپہر، رات یا اسنیکس میں محفوظ کریں۔ دن کا جائزہ لیں، مقدار میں تبدیلی کریں اور تاریخ ٹریک کریں۔",
  "Liquid & portion support": "مائع اور مقدار کی سہولت",
  "Track drinks and dishes in grams or millilitres. Liquid items use density-aware estimates so milk, juice, and water stay sensible.": "مشروبات اور کھانے گرام یا ملی لیٹر میں ٹریک کریں۔ مائع اشیاء کثافت کے مطابق اندازہ لگاتی ہیں تاکہ دودھ، جوس اور پانی درست رہیں۔",
  "Private by default": "بنیادی طور پر نجی",
  "Food-only scanning rejects unrelated images. Your diary and scan history belong to your account, not an ad network.": "صرف کھانے کی اسکیننگ غیر متعلقہ تصاویر مسترد کرتی ہے۔ آپ کی ڈائری اور تاریخ آپ کے اکاؤنٹ کی ہے، کسی اشتہاری نیٹ ورک کی نہیں۔",
  "How it works": "یہ کیسے کام کرتا ہے",
  "Three steps to a clearer plate": "واضح پلیٹ تک تین قدم",
  "Scan, confirm, and save. You always review the result before it counts.": "اسکین کریں، تصدیق کریں اور محفوظ کریں۔ نتیجہ شمار ہونے سے پہلے آپ اس کا جائزہ لیتے ہیں۔",
  "Scan your food": "اپنا کھانا اسکین کریں",
  "Use your camera or upload a photo. The scanner accepts food images only and guides you if the photo isn't clear.": "کیمرہ استعمال کریں یا تصویر اپ لوڈ کریں۔ اسکینر صرف کھانے کی تصاویر قبول کرتا ہے اور غیر واضح تصویر پر رہنمائی کرتا ہے۔",
  "Review the estimate": "اندازے کا جائزہ لیں",
  "Confirm the food name and serving size. MeraKhana AI calculates nutrition using USDA data and shows the source.": "کھانے کا نام اور مقدار کی تصدیق کریں۔ میرا کھانا AI USDA ڈیٹا سے نیوٹریشن حساب کرتا ہے اور ذریعہ دکھاتا ہے۔",
  "Save to your diary": "اپنی ڈائری میں محفوظ کریں",
  "Add the meal to your daily diary, see your totals, and look back at your food history whenever you need it.": "کھانا روزانہ ڈائری میں شامل کریں، مجموعی تعداد دیکھیں اور جب چاہیں اپنی تاریخ دیکھیں۔",
  "Built for real meals": "حقیقی کھانوں کے لیے",
  "Pakistani favourites and everyday foods": "پاکستانی پسندیدہ اور روزمرہ کھانے",
  "MeraKhana AI is designed to recognize common South Asian dishes alongside international meals. When a dish has no exact database match, we use a clearly labelled estimate — never a fake exact number.": "میرا کھانا AI عام جنوبی ایشیائی اور بین الاقوامی کھانوں کی شناخت کے لیے بنایا گیا ہے۔ جب ڈیٹا میں درست مطابقت نہ ہو تو ہم واضح اندازہ استعمال کرتے ہیں — جعلی درست تعداد کبھی نہیں۔",
  "Supported food examples": "معاون کھانوں کی مثالیں",
  "Sample estimate": "نمونہ اندازہ",
  "Photo-based values are estimates. You can edit name and portion before saving.": "تصویر پر مبنی اقدار اندازے ہیں۔ محفوظ کرنے سے پہلے نام اور مقدار میں تبدیلی کر سکتے ہیں۔",
  "Daal Chawal": "دال چاول",
  "Chicken Tikka": "چکن تکہ",
  "Fresh Salad": "تازہ سلاد",
  "Roti": "روٹی",
  "Estimated serving": "اندازاً سرونگ",
  "High": "زیادہ",
  "Medium": "درمیانہ",
  "Honest by design": "بنیاد ہی ایمانداری",
  "Nutrition guidance you can trust.": "نیوٹریشن رہنمائی جس پر بھروسہ کریں۔",
  "MeraKhana AI gives practical estimates to help you understand your meals. It does not guess silently: it shows confidence, labels estimates, and lets you correct details before saving.": "میرا کھانا AI عملی اندازے دیتا ہے تاکہ آپ اپنے کھانے سمجھ سکیں۔ یہ خاموشی سے اندازہ نہیں لگاتا: اعتماد دکھاتا ہے، اندازے واضح کرتا ہے اور محفوظ کرنے سے پہلے درستگی کی اجازت دیتا ہے۔",
  "Food-only scanning — non-food images are rejected.": "صرف کھانے کی اسکیننگ — غیر کھانے کی تصاویر مسترد۔",
  "USDA-backed nutrition lookup with transparent source labels.": "شفاف ذرائع کے ساتھ USDA پر مبنی نیوٹریشن تلاش۔",
  "No aggressive weight-loss targets. Balanced, neutral presentation.": "وزن کم کرنے کے سخت ہدف نہیں۔ متوازن اور غیر جانبدار انداز۔",
  "FAQ": "عام سوالات",
  "Questions, answered": "سوالات کے جوابات",
  "What to expect from photo-based nutrition estimates.": "تصویر پر مبنی نیوٹریشن اندازوں سے کیا توقع رکھیں۔",
  "How accurate are the nutrition values?": "نیوٹریشن اقدار کتنی درست ہیں؟",
  "Values are estimates based on the identified food, your confirmed portion, and USDA data where available. Recipes vary, so treat numbers as a helpful guide — not a lab measurement.": "اقدار شناخت شدہ کھانے، آپ کی تصدیق شدہ مقدار اور دستیاب USDA ڈیٹا پر مبنی اندازے ہیں۔ ترکیبیں مختلف ہوتی ہیں، اس لیے انہیں رہنما سمجھیں — لیب پیمائش نہیں۔",
  "Can I scan drinks and liquids?": "کیا میں مشروبات اور مائع اشیاء اسکین کر سکتا ہوں؟",
  "Yes. Liquids can be tracked in millilitres, and the estimate uses density-aware values so milk, juice, and water are handled sensibly.": "جی ہاں۔ مائع اشیاء ملی لیٹر میں ٹریک ہو سکتی ہیں اور اندازہ کثافت کے مطابق ہوتا ہے تاکہ دودھ، جوس اور پانی درست رہیں۔",
  "Does it recognize Pakistani foods?": "کیا یہ پاکستانی کھانے پہچانتا ہے؟",
  "Common dishes like biryani, nihari, haleem, karahi, daal, roti, and more are supported. When there is no exact match, MeraKhana AI uses a clearly labelled estimate.": "بریانی، نہاری، حلیم، کڑاہی، دال، روٹی وغیرہ معاون ہیں۔ درست مطابقت نہ ہونے پر میرا کھانا AI واضح اندازہ استعمال کرتا ہے۔",
  "How do plans and payments work?": "پلانز اور ادائیگی کیسے کام کرتی ہے؟",
  "Plans are priced in PKR and paid manually through JazzCash, Easypaisa, SadaPay, or Zindigi. Upload your payment screenshot, and the plan activates after verification. You can cancel instantly from your dashboard.": "پلانز PKR میں ہیں اور JazzCash، Easypaisa، SadaPay یا Zindigi سے دستی ادائیگی ہوتی ہے۔ ادائیگی کا اسکرین شاٹ اپ لوڈ کریں، تصدیق کے بعد پلان فعال ہو جاتا ہے۔ ڈیش بورڈ سے فوری منسوخ کر سکتے ہیں۔",
  "Ready when you are": "جب آپ تیار ہوں",
  "Start scanning your meals today": "آج ہی اپنے کھانے اسکین کرنا شروع کریں",
  "Create a free account and keep your food diary in one place.": "مفت اکاؤنٹ بنائیں اور اپنی فوڈ ڈائری ایک جگہ رکھیں۔",
  "Create free account": "مفت اکاؤنٹ بنائیں",
  "I already have an account": "میرا اکاؤنٹ پہلے سے ہے",
  "AI-powered food scanning and nutrition tracking. Food-only, private, and built for everyday meals.": "AI سے چلنے والی فوڈ اسکیننگ اور نیوٹریشن ٹریکنگ۔ صرف کھانے کے لیے، نجی اور روزمرہ کھانوں کے لیے۔",
  "Supported foods": "معاون کھانے",
  "Create account": "اکاؤنٹ بنائیں",

  // Auth
  "Welcome back": "خوش آمدید",
  "Enter your details to access your dashboard.": "اپنے ڈیش بورڈ تک رسائی کے لیے تفصیلات درج کریں۔",
  "Log in to scan meals, review nutrition estimates, and keep track of your daily food history.": "کھانا اسکین کرنے، نیوٹریشن اندازے دیکھنے اور روزانہ کی فوڈ ہسٹری رکھنے کے لیے لاگ ان کریں۔",
  "Email address": "ای میل ایڈریس",
  "Password": "پاس ورڈ",
  "Forgot password?": "پاس ورڈ بھول گئے؟",
  "Don’t have an account?": "اکاؤنٹ نہیں ہے؟",
  "Create one": "ایک بنائیں",
  "Create your account": "اپنا اکاؤنٹ بنائیں",
  "Create your account to scan meals, save nutrition estimates, and build a personal food diary.": "کھانا اسکین کرنے، نیوٹریشن اندازے محفوظ کرنے اور ذاتی فوڈ ڈائری بنانے کے لیے اکاؤنٹ بنائیں۔",
  "Full name": "پورا نام",
  "Confirm password": "پاس ورڈ کی تصدیق",
  "Create a password": "پاس ورڈ بنائیں",
  "Enter your password": "اپنا پاس ورڈ درج کریں",
  "Confirm your password": "اپنے پاس ورڈ کی تصدیق کریں",
  "At least 6 characters.": "کم از کم 6 حروف۔",
  "Already have an account?": "پہلے سے اکاؤنٹ ہے؟",
  "By continuing, you agree to use MeraKhana AI responsibly. Nutrition values are estimates, not medical advice.": "جاری رکھ کر آپ میرا کھانا AI کو ذمہ داری سے استعمال کرنے پر راضی ہیں۔ نیوٹریشن اقدار اندازے ہیں، طبی مشورہ نہیں۔",
  "Your name": "آپ کا نام",
  "you@example.com": "you@example.com",

  // Dashboard
  "Good day": "روز بخیر",
  "Here’s your food and nutrition summary for today.": "آج کی آپ کی خوراک اور نیوٹریشن کا خلاصہ۔",
  "Estimated today": "آج کا اندازہ",
  "Today’s meals": "آج کے کھانے",
  "Weekly nutrition": "ہفتہ وار نیوٹریشن",
  "A quick look at your MeraKhana AI usage.": "آپ کے میرا کھانا AI استعمال پر ایک نظر۔",
  "Your latest analysed meals.": "آپ کے حالیہ تجزیہ شدہ کھانے۔",
  "Your daily nutrition overview": "آپ کی روزانہ نیوٹریشن کی جھلک",
  "Calories": "کیلوریز",
  "Protein": "پروٹین",
  "Carbs": "کاربوہائیڈریٹس",
  "Fat": "چکنائی",
  "Fiber": "فائبر",
  "Sodium": "سوڈیم",
  "Breakfast": "ناشتہ",
  "Lunch": "دوپہر کا کھانا",
  "Dinner": "رات کا کھانا",
  "Snack": "اسنیک",
  "Today": "آج",
  "No breakfast logged.": "ناشتہ درج نہیں۔",
  "No lunch logged.": "دوپہر کا کھانا درج نہیں۔",
  "No dinner logged.": "رات کا کھانا درج نہیں۔",
  "No snacks logged.": "کوئی اسنیک درج نہیں۔",
  "No meals saved today.": "آج کوئی کھانا محفوظ نہیں۔",
  "No scans yet.": "ابھی کوئی اسکین نہیں۔",
  "Recent food scans": "حالیہ فوڈ اسکینز",
  "Add food manually": "کھانا دستی شامل کریں",
  "Add Food Manually": "کھانا دستی شامل کریں",
  "View all": "سب دیکھیں",

  // Scanner
  "Scan Pakistani and international foods": "پاکستانی اور بین الاقوامی کھانے اسکین کریں",
  "Food images only. We’ll reject non-food photos.": "صرف کھانے کی تصاویر۔ غیر کھانے کی تصاویر مسترد ہوں گی۔",
  "Take a photo or upload an image to identify food": "کھانا شناخت کرنے کے لیے تصویر لیں یا اپ لوڈ کریں",
  "Capture photo": "تصویر لیں",
  "Upload image": "تصویر اپ لوڈ کریں",
  "Choose screenshot": "اسکرین شاٹ منتخب کریں",
  "Open camera": "کیمرہ کھولیں",
  "Close camera": "کیمرہ بند کریں",
  "Drop a food photo here": "کھانے کی تصویر یہاں چھوڑیں",
  "or click to browse": "یا براؤز کرنے کے لیے کلک کریں",
  "JPG, PNG or WEBP": "JPG، PNG یا WEBP",
  "Food photo": "کھانے کی تصویر",
  "Use good lighting": "اچھی روشنی استعمال کریں",
  "Center the food": "کھانے کو درمیان میں رکھیں",
  "Keep the full meal in frame. Avoid cutting off parts of the plate.": "پورا کھانا فریم میں رکھیں۔ پلیٹ کے حصے نہ کاٹیں۔",
  "Natural light works best. Avoid heavy shadows and blurry photos.": "قدرتی روشنی بہترین ہے۔ گہرے سائے اور دھندلی تصاویر سے بچیں۔",
  "A clear photo helps the AI estimate more accurately.": "واضح تصویر AI کو زیادہ درست اندازہ لگانے میں مدد دیتی ہے۔",
  "Analyzing your food photo": "آپ کی کھانے کی تصویر کا تجزیہ ہو رہا ہے",
  "Identifying food and estimating portion": "کھانا شناخت اور مقدار کا اندازہ",
  "This can take a few seconds. Please keep this page open.": "اس میں چند سیکنڈ لگ سکتے ہیں۔ براہ کرم یہ صفحہ کھلا رکھیں۔",
  "Tips for better results": "بہتر نتائج کے لیے مشورے",

  // Results
  "Food Results": "کھانے کے نتائج",
  "Review, adjust, and save your meal": "اپنے کھانے کا جائزہ لیں، تبدیلی کریں اور محفوظ کریں",
  "Identified food": "شناخت شدہ کھانا",
  "Meal category": "کھانے کی قسم",
  "Serving size": "سرونگ سائز",
  "Food name": "کھانے کا نام",
  "Grams (g)": "گرام (g)",
  "Millilitres (ml)": "ملی لیٹر (ml)",
  "Ounces (oz)": "اونس (oz)",
  "Calories (kcal)": "کیلوریز (kcal)",
  "Protein (g)": "پروٹین (g)",
  "Carbs (g)": "کاربوہائیڈریٹس (g)",
  "Fat (g)": "چکنائی (g)",
  "Nutrition details": "نیوٹریشن تفصیلات",
  "Estimated values for the selected serving.": "منتخب سرونگ کے لیے اندازاً اقدار۔",
  "Recalculate nutrition": "نیوٹریشن دوبارہ حساب کریں",
  "Recalculation uses the USDA lookup based on the food name and serving size you confirm.": "دوبارہ حساب آپ کے تصدیق شدہ نام اور مقدار کی بنیاد پر USDA تلاش استعمال کرتا ہے۔",
  "Save to Food Diary": "فوڈ ڈائری میں محفوظ کریں",
  "Save meal": "کھانا محفوظ کریں",
  "Scan another": "دوبارہ اسکین کریں",
  "Scan another food": "دوسرا کھانا اسکین کریں",
  "Confidence: —": "اعتماد: —",
  "Ingredients & source": "اجزاء اور ذریعہ",
  "Nutrition source": "نیوٹریشن ذریعہ",
  "Detected ingredients": "شناخت شدہ اجزاء",
  "Multiple items detected": "متعدد اشیاء ملیں",
  "Adjust details": "تفصیلات درست کریں",
  "No scan result to show": "دکھانے کے لیے کوئی نتیجہ نہیں",
  "Scan a food photo first, or open a saved scan from your history.": "پہلے کھانے کی تصویر اسکین کریں یا تاریخ سے محفوظ اسکین کھولیں۔",
  "Review and edit estimates before saving": "محفوظ کرنے سے پہلے اندازوں کا جائزہ لیں اور تبدیلی کریں",
  "After analysis, confirm the food name and portion. Nutrition values are always estimates.": "تجزیے کے بعد کھانے کا نام اور مقدار کی تصدیق کریں۔ نیوٹریشن اقدار ہمیشہ اندازے ہیں۔",
  "Photo-based identification and nutrition values are estimates. Confirm the food name and serving size before saving.": "تصویر پر مبنی شناخت اور نیوٹریشن اقدار اندازے ہیں۔ محفوظ کرنے سے پہلے نام اور مقدار کی تصدیق کریں۔",
  "Serving": "سرونگ",
  "Calories (low to high)": "کیلوریز (کم سے زیادہ)",
  "Calories (high to low)": "کیلوریز (زیادہ سے کم)",
  "Newest first": "نئے پہلے",
  "Oldest first": "پرانے پہلے",

  // Diary / History
  "Your food diary, ready when you are.": "آپ کی فوڈ ڈائری، جب آپ تیار ہوں۔",
  "Daily log": "روزانہ ریکارڈ",
  "Meals saved for the selected day.": "منتخب دن کے محفوظ کھانے۔",
  "Daily total": "روزانہ مجموعہ",
  "Estimated totals for this day.": "اس دن کے اندازاً مجموعے۔",
  "Meal": "کھانا",
  "Order": "ترتیب",
  "Action": "عمل",
  "Delete": "حذف کریں",
  "Edit diary entry": "ڈائری اندراج میں تبدیلی",
  "Update meal details and nutrition.": "کھانے کی تفصیلات اور نیوٹریشن اپ ڈیٹ کریں۔",
  "Save changes": "تبدیلیاں محفوظ کریں",
  "Edit portion / name": "مقدار / نام میں تبدیلی",
  "Date": "تاریخ",
  "Food": "کھانا",
  "Scan History": "اسکین تاریخ",
  "Search and review your past food scans.": "اپنے پچھلے فوڈ اسکینز تلاش اور جائزہ لیں۔",
  "Your previously scanned foods": "آپ کے پہلے اسکین شدہ کھانے",
  "All scans": "تمام اسکینز",
  "Saved scans": "محفوظ اسکینز",
  "Diary entries": "ڈائری اندراجات",
  "Search by food name...": "کھانے کے نام سے تلاش کریں...",
  "Sort": "ترتیب دیں",
  "Source": "ذریعہ",
  "Look up nutrition": "نیوٹریشن تلاش کریں",
  "Look up & add": "تلاش کریں اور شامل کریں",
  "Look up & save": "تلاش کریں اور محفوظ کریں",
  "Add food manually (no photo)": "کھانا دستی شامل کریں (تصویر کے بغیر)",
  "Enter a food name and serving size to look up nutrition without scanning a photo.": "تصویر اسکین کیے بغیر نیوٹریشن دیکھنے کے لیے کھانے کا نام اور مقدار درج کریں۔",
  "Search nutrition by food name and serving size.": "کھانے کے نام اور مقدار سے نیوٹریشن تلاش کریں۔",
  "e.g., Chicken Biryani": "مثلاً چکن بریانی",
  "e.g., Chicken Karahi": "مثلاً چکن کڑاہی",
  "e.g., Roti, Daal, Apple": "مثلاً روٹی، دال، سیب",
  "Look up a food and save it.": "کھانا تلاش کریں اور محفوظ کریں۔",
  "Choose a meal category and confirm.": "کھانے کی قسم منتخب کریں اور تصدیق کریں۔",
  "Estimates only.": "صرف اندازے۔",
  "Estimate only.": "صرف اندازہ۔",
  "Today’s macro balance": "آج کا میکرو توازن",
  "A simple breakdown of today’s saved meals.": "آج کے محفوظ کھانوں کی سادہ تفصیل۔",
  "Estimated calories and macros from your saved meals (last 7 days).": "آپ کے محفوظ کھانوں سے اندازاً کیلوریز اور میکروز (گزشتہ 7 دن)۔",
  "Totals are estimates based on the servings you saved. Use them as a general guide.": "مجموعے آپ کی محفوظ مقداروں پر مبنی اندازے ہیں۔ انہیں عمومی رہنما سمجھیں۔",
  "Successfully deleted": "کامیابی سے حذف ہو گیا",

  // Profile
  "Your account information": "آپ کے اکاؤنٹ کی معلومات",
  "Personal details": "ذاتی تفصیلات",
  "Update your name. Email is managed by your account.": "اپنا نام اپ ڈیٹ کریں۔ ای میل اکاؤنٹ کے ذریعے منظم ہوتی ہے۔",
  "Account summary": "اکاؤنٹ کا خلاصہ",
  "Account type": "اکاؤنٹ کی قسم",
  "Member since": "رکنیت از",
  "Security": "سیکیورٹی",
  "New password": "نیا پاس ورڈ",
  "Confirm new password": "نئے پاس ورڈ کی تصدیق",
  "Update password": "پاس ورڈ اپ ڈیٹ کریں",
  "Password and session.": "پاس ورڈ اور سیشن۔",
  "Log out of MeraKhana AI on this device.": "اس ڈیوائس پر میرا کھانا AI سے لاگ آؤٹ کریں۔",
  "Email changes are not handled in this demo.": "اس ڈیمو میں ای میل تبدیلی دستیاب نہیں۔",
  "Payment history": "ادائیگی کی تاریخ",
  "Manage plan": "پلان منظم کریں",
  "Cancel plan": "پلان منسوخ کریں",

  // Settings
  "Manage preferences and account": "ترجیحات اور اکاؤنٹ منظم کریں",
  "Preferences": "ترجیحات",
  "Default meal category": "پہلے سے کھانے کی قسم",
  "Default serving unit": "پہلے سے سرونگ یونٹ",
  "Compact table layout": "کمپیکٹ ٹیبل لے آؤٹ",
  "Save preferences": "ترجیحات محفوظ کریں",
  "These settings are saved on this device.": "یہ ترتیبات اس ڈیوائس پر محفوظ ہیں۔",
  "About this app": "اس ایپ کے بارے میں",
  "MeraKhana AI provides nutrition estimates for informational purposes and does not replace professional medical advice.": "میرا کھانا AI معلوماتی اندازے فراہم کرتا ہے اور پیشہ ورانہ طبی مشورے کا متبادل نہیں۔",
  "Important notes about estimates and data.": "اندازوں اور ڈیٹا کے بارے میں اہم نوٹس۔",
  "Grams": "گرام",
  "Millilitres": "ملی لیٹر",
  "Ounces": "اونس",
  "Session": "سیشن",
  "Display": "ڈسپلے",
  "Language": "زبان",
  "Profile": "پروفائل",

  // Pricing / plans
  "Pick a plan that fits your plate.": "اپنی پلیٹ کے مطابق پلان منتخب کریں۔",
  "Simple PKR pricing with weekly, monthly, yearly, and lifetime options. Change billing cycle below. All amounts are in PKR.": "ہفتہ وار، ماہانہ، سالانہ اور لائف ٹائم آپشنز کے ساتھ آسان PKR قیمتیں۔ نیچے بلنگ سائیکل تبدیل کریں۔ تمام رقم PKR میں ہے۔",
  "Billing cycle": "بلنگ سائیکل",
  "Weekly": "ہفتہ وار",
  "Monthly": "ماہانہ",
  "Yearly": "سالانہ",
  "Lifetime": "لائف ٹائم",
  "Starter": "اسٹارٹر",
  "Plus": "پلس",
  "Pro": "پرو",
  "Yearly saves up to 33%. Lifetime is a one-time payment.": "سالانہ میں 33% تک بچت۔ لائف ٹائم ایک بار کی ادائیگی ہے۔",
  "Start new 30-minute window": "30 منٹ کی نئی مدت شروع کریں",
  "Complete your payment": "اپنی ادائیگی مکمل کریں",
  "1. Choose how you want to pay": "1. ادائیگی کا طریقہ منتخب کریں",
  "2. Upload the payment screenshot": "2. ادائیگی کا اسکرین شاٹ اپ لوڈ کریں",
  "Choose JazzCash, SadaPay, ZindigiPay, or Easypaisa at checkout. Send the exact amount to": "چیک آؤٹ پر JazzCash، SadaPay، ZindigiPay یا Easypaisa منتخب کریں۔ درست رقم بھیجیں",
  "to the account below. Use your order number as the payment reference if your app allows it.": "نیچے دیے گئے اکاؤنٹ پر۔ اگر ایپ اجازت دے تو آرڈر نمبر بطور حوالہ استعمال کریں۔",
  "within 30 minutes, then upload the payment screenshot for AI verification.": "30 منٹ کے اندر، پھر AI تصدیق کے لیے ادائیگی کا اسکرین شاٹ اپ لوڈ کریں۔",
  "Manual payment:": "دستی ادائیگی:",
  "Muhammad Jamil · 0312 7878734": "محمد جمیل · 0312 7878734",
  "Continue to payment": "ادائیگی کی طرف بڑھیں",
  "Verify payment": "ادائیگی کی تصدیق کریں",
  "Pay later": "بعد میں ادا کریں",
  "Time left to complete payment": "ادائیگی مکمل کرنے کا باقی وقت",
  "Plan activated": "پلان فعال ہو گیا",
  "No active plan": "کوئی فعال پلان نہیں",
  "Choose a plan to get started": "شروع کرنے کے لیے پلان منتخب کریں",
  "Weekly, monthly, yearly, and lifetime plans in PKR.": "PKR میں ہفتہ وار، ماہانہ، سالانہ اور لائف ٹائم پلانز۔",
  "Active plan": "فعال پلان",
  "Verified": "تصدیق شدہ",
  "Pending": "زیرِ التواء",
  "Failed": "ناکام",
  "Expired": "میعاد ختم",
  "Cancelled": "منسوخ",
  "Activated manually": "دستی فعال کیا گیا",
  "Lifetime access": "لائف ٹائم رسائی",
  "Payment history": "ادائیگی کی تاریخ",
  "Transaction": "لین دین",
  "Amount": "رقم",
  "Status": "حالت",
  "Method": "طریقہ",
  "Plan": "پلان",
  "Common questions": "عام سوالات",
  "Can I switch billing later?": "کیا میں بعد میں بلنگ تبدیل کر سکتا ہوں؟",
  "Yes. Pick weekly, monthly, yearly, or lifetime at any time. Your new cycle starts on the next renewal date.": "جی ہاں۔ کسی بھی وقت ہفتہ وار، ماہانہ، سالانہ یا لائف ٹائم منتخب کریں۔ نیا سائیکل اگلی تجدید کی تاریخ سے شروع ہوگا۔",
  "How do I pay?": "میں ادائیگی کیسے کروں؟",
  "Scan a food photo first, or open a saved scan from your history.": "پہلے کھانے کی تصویر اسکین کریں یا تاریخ سے محفوظ اسکین کھولیں۔",
  "Pricing in Pakistani Rupees": "پاکستانی روپے میں قیمتیں",
  "Most popular": "سب سے مقبول",
  "Current plan": "موجودہ پلان",

  // Toasts / misc
  "Subscription cancelled instantly.": "سبسکرپشن فوری منسوخ ہو گئی۔",
  "Please check the details and try again.": "براہ کرم تفصیلات دیکھیں اور دوبارہ کوشش کریں۔",
  "Camera access was blocked.": "کیمرہ رسائی بند تھی۔",
  "Something went wrong. Please try again.": "کچھ غلط ہو گیا۔ براہ کرم دوبارہ کوشش کریں۔",
  "Saved to your diary.": "آپ کی ڈائری میں محفوظ ہو گیا۔",
  "Meal saved to your diary.": "کھانا آپ کی ڈائری میں محفوظ ہو گیا۔",
  "Please select a food image.": "براہ کرم کھانے کی تصویر منتخب کریں۔",
  "No active plan to cancel.": "منسوخ کرنے کے لیے کوئی فعال پلان نہیں۔",
  "Cancel this plan now?": "کیا یہ پلان ابھی منسوخ کریں؟",

  // Dynamic labels (fragments)
  "View history": "تاریخ دیکھیں",
  "Open diary": "ڈائری کھولیں",
  "Add Food": "کھانا شامل کریں",
  "Scan": "اسکین",
  "Clear": "صاف کریں",
  "Cancel": "منسوخ کریں",
  "Close": "بند کریں",
  "Send": "بھیجیں",
  "Quick add": "فوری شامل کریں",
  "Notes": "نوٹس",
  "Search": "تلاش",
  "Home": "ہوم",

  // Additional page copy
  "(optional)": "(اختیاری)",
  "+ international foods": "+ بین الاقوامی کھانے",
  "Analyze Food": "کھانے کا تجزیہ کریں",
  "Carbohydrates": "کاربوہائیڈریٹس",
  "Demo mode:": "ڈیمو موڈ:",
  "Food only.": "صرف کھانا۔",
  "Food-only AI": "صرف کھانے کے لیے AI",
  "Food-only AI scanning with confidence labels": "اعتماد کے لیبلوں کے ساتھ صرف کھانے کی AI اسکیننگ",
  "Food-only scanning.": "صرف کھانے کی اسکیننگ۔",
  "Foods": "کھانے",
  "Make food tracking simple.": "کھانا ٹریک کرنا آسان بنائیں۔",
  "Meals saved in your diary for today.": "آج کے لیے آپ کی ڈائری میں محفوظ کھانے۔",
  "One meal at a time": "ایک وقت میں ایک کھانا",
  "Preparing your results": "آپ کے نتائج تیار ہو رہے ہیں",
  "Private diary and scan history per account": "ہر اکاؤنٹ کے لیے نجی ڈائری اور اسکین تاریخ",
  "Remove image": "تصویر ہٹائیں",
  "Requires Supabase auth to be configured.": "Supabase تصدیق کی ترتیب ضروری ہے۔",
  "Start scanning food and tracking nutrition in minutes.": "منٹوں میں کھانا اسکین کرنا اور نیوٹریشن ٹریک کرنا شروع کریں۔",
  "Track meals and daily nutrition": "کھانے اور روزانہ نیوٹریشن ٹریک کریں",
  "USDA-backed nutrition estimates you can edit": "USDA پر مبنی نیوٹریشن اندازے جن میں آپ تبدیلی کر سکتے ہیں",
  "Use camera (live) or upload from your device.": "کیمرہ (لائیو) استعمال کریں یا اپنی ڈیوائس سے اپ لوڈ کریں۔",
  "Uses USDA lookup when available. You can edit entries after saving.": "دستیاب ہونے پر USDA تلاش استعمال ہوتی ہے۔ محفوظ کرنے کے بعد اندراجات میں تبدیلی کر سکتے ہیں۔",
  "What counts as a scan?": "اسکین کیا شمار ہوتا ہے؟",
  "What the AI detected and where nutrition came from.": "AI نے کیا شناخت کیا اور نیوٹریشن کہاں سے آئی۔",
  "You can edit results": "آپ نتائج میں تبدیلی کر سکتے ہیں",
  "Your own private diary and history": "آپ کی اپنی نجی ڈائری اور تاریخ",
  "Your scans and diary belong to your account. Images are stored in your private storage bucket when enabled.": "آپ کے اسکینز اور ڈائری آپ کے اکاؤنٹ کی ہیں۔ فعال ہونے پر تصاویر آپ کی نجی اسٹوریج میں محفوظ ہوتی ہیں۔",
  "Each photo you analyze with the AI food scanner counts as one scan. Manual food lookups do not count.": "AI فوڈ اسکینر سے تجزیہ کردہ ہر تصویر ایک اسکین شمار ہوتی ہے۔ دستی فوڈ تلاش شمار نہیں ہوتی۔",
  "Food identification, portion size, and nutrition values are estimates based on the photo and available database matches. Always confirm details before saving. This app does not provide medical advice.": "کھانے کی شناخت، مقدار اور نیوٹریشن اقدار تصویر اور دستیاب ڈیٹا میچوں پر مبنی اندازے ہیں۔ محفوظ کرنے سے پہلے ہمیشہ تفصیلات کی تصدیق کریں۔ یہ ایپ طبی مشورہ فراہم نہیں کرتی۔",
  "Is my food data private?": "کیا میرا فوڈ ڈیٹا نجی ہے؟",
  "MeraKhana AI stores your food records in your account. When Supabase is configured, your data is protected by Row Level Security so only you can access it.": "میرا کھانا AI آپ کے فوڈ ریکارڈ آپ کے اکاؤنٹ میں محفوظ کرتا ہے۔ Supabase کی ترتیب پر آپ کا ڈیٹا Row Level Security سے محفوظ ہوتا ہے تاکہ صرف آپ اس تک رسائی رکھیں۔",
  "MeraKhana AI is designed for food images. Non-food photos are rejected. Nutrition lookups use USDA FoodData Central when configured, with Open Food Facts as an optional fallback for packaged foods.": "میرا کھانا AI کھانے کی تصاویر کے لیے بنایا گیا ہے۔ غیر کھانے کی تصاویر مسترد ہوتی ہیں۔ نیوٹریشن تلاش ترتیب پر USDA FoodData Central استعمال کرتی ہے، پیک شدہ کھانوں کے لیے Open Food Facts اختیاری متبادل ہے۔",
  "Mixed plates are supported, but a clear single dish gives the best estimate.": "مخلوط پلیٹیں معاون ہیں، مگر واضح واحد ڈش بہترین اندازہ دیتی ہے۔",
  "Non-food images will be rejected. Nutrition values are estimates and may vary by recipe and portion.": "غیر کھانے کی تصاویر مسترد ہوں گی۔ نیوٹریشن اقدار اندازے ہیں اور ترکیب و مقدار کے مطابق مختلف ہو سکتی ہیں۔",
  "Nutrition values are estimates and may vary by recipe and portion.": "نیوٹریشن اقدار اندازے ہیں اور ترکیب و مقدار کے مطابق مختلف ہو سکتی ہیں۔",
  "Nutrition values are estimates based on your confirmed servings. For balanced eating, use these numbers as a helpful guide — not a strict target.": "نیوٹریشن اقدار آپ کی تصدیق شدہ سرونگوں پر مبنی اندازے ہیں۔ متوازن خوراک کے لیے ان نمبروں کو رہنما سمجھیں — سخت ہدف نہیں۔",
  "Send the exact amount shown above. When you continue, a 30-minute timer starts. Upload the payment screenshot before the timer ends.": "اوپر دکھائی گئی درست رقم بھیجیں۔ جاری رکھنے پر 30 منٹ کا ٹائمر شروع ہوتا ہے۔ ٹائمر ختم ہونے سے پہلے ادائیگی کا اسکرین شاٹ اپ لوڈ کریں۔",
  ". After you continue, you get 30 minutes to upload the payment screenshot. AI checks the amount, recipient, and payment time, then shows the result. Screenshot checks are a convenience, not a bank guarantee.": "۔ جاری رکھنے کے بعد آپ کو ادائیگی کا اسکرین شاٹ اپ لوڈ کرنے کے لیے 30 منٹ ملتے ہیں۔ AI رقم، وصول کنندہ اور ادائیگی کا وقت جانچتا ہے، پھر نتیجہ دکھاتا ہے۔ اسکرین شاٹ جانچ سہولت ہے، بینک ضمانت نہیں۔",
  'AI checks that the screenshot shows the exact amount, the recipient "Muhammad Jamil", and a payment time inside your 30-minute window. If any detail is missing, the payment is not verified.': "AI جانچتا ہے کہ اسکرین شاٹ میں درست رقم، وصول کنندہ \"محمد جمیل\" اور آپ کی 30 منٹ کی مدت کے اندر ادائیگی کا وقت موجود ہو۔ کوئی تفصیل غائب ہو تو ادائیگی تصدیق نہیں ہوتی۔",
  "Supabase is not configured yet. You can create a local demo account on this device. Add your Supabase keys in": "Supabase ابھی ترتیب نہیں دیا گیا۔ آپ اس ڈیوائس پر مقامی ڈیمو اکاؤنٹ بنا سکتے ہیں۔ اپنے Supabase کیز شامل کریں",
  "Supabase is not configured yet. Your account will be stored locally on this device for testing. Add Supabase keys in": "Supabase ابھی ترتیب نہیں دیا گیا۔ آپ کا اکاؤنٹ جانچ کے لیے اس ڈیوائس پر مقامی طور پر محفوظ ہوگا۔ Supabase کیز شامل کریں",
  "for real multi-device auth.": "حقیقی کثیر ڈیوائس تصدیق کے لیے۔",
  "to enable real authentication.": "حقیقی تصدیق فعال کرنے کے لیے۔",
  "JPG, PNG, or WEBP · Max 10 MB (auto-compressed before analysis)": "JPG، PNG یا WEBP · زیادہ سے زیادہ 10 MB (تجزیے سے پہلے خودکار کمپریس)",
  "Looking up nutrition data": "نیوٹریشن ڈیٹا تلاش ہو رہا ہے",
  "© 2026 MeraKhana AI": "© 2026 میرا کھانا AI",
  "© 2026 MeraKhana AI. All rights reserved.": "© 2026 میرا کھانا AI۔ جملہ حقوق محفوظ ہیں۔",
  "🍳 Breakfast": "🍳 ناشتہ",
  "🥗 Lunch": "🥗 دوپہر کا کھانا",
  "🍽️ Dinner": "🍽️ رات کا کھانا",
  "🍎 Snacks": "🍎 اسنیکس",
  "Chana": "چنے",
  "Chapati / Roti": "چپاتی / روٹی",
  "Chicken Karahi": "چکن کڑاہی",
  "Daal": "دال",
  "Haleem": "حلیم",
  "Nihari": "نہاری",
  "Paratha": "پراٹھا",
  "Pulao": "پلاؤ",
  "Rice": "چاول",
  "Salad": "سلاد",
  "Samosa": "سموسہ",
  "Seekh Kebab": "سیخ کباب",
  "MeraKhana AI": "میرا کھانا AI",
  "pay by JazzCash, SadaPay, ZindigiPay, or Easypaisa to": "JazzCash، SadaPay، ZindigiPay یا Easypaisa سے ادائیگی کریں",
  "Link visits": "لنک وزٹس",
  "Paid referrals": "ادا شدہ ریفرلز",
  "Admin panel": "ایڈمن پینل",
  "Users, revenue, affiliates and system overview.": "صارفین، آمدنی، افیلی ایٹس اور سسٹم کا جائزہ۔",
  "Refresh": "ریفریش",
  "Total users": "کل صارفین",
  "Registered accounts": "رجسٹرڈ اکاؤنٹس",
  "Active users": "فعال صارفین",
  "Accounts on this device/data": "اس ڈیوائس/ڈیٹا پر اکاؤنٹس",
  "Payments collected": "وصول شدہ ادائیگیاں",
  "Verified payments (PKR)": "تصدیق شدہ ادائیگیاں (PKR)",
  "Total affiliates": "کل افیلی ایٹس",
  "Referral partners": "ریفرل پارٹنرز",
  "Affiliate clicks": "افیلی ایٹ کلکس",
  "Referral link clicks": "ریفرل لنک کلکس",
  "Conversions": "کنورژنز",
  "Paid referred orders": "ادا شدہ ریفرڈ آرڈرز",
  "Commission owed": "واجب الادا کمیشن",
  "Affiliate commission (verified)": "افیلی ایٹ کمیشن (تصدیق شدہ)",
  "Verified payments": "تصدیق شدہ ادائیگیاں",
  "Successful screenshot verifications": "کامیاب اسکرین شاٹ تصدیقات",
  "Users": "صارفین",
  "Registered users (local/demo + profile records when available).": "رجسٹرڈ صارفین (لوکل/ڈیمو + پروفائل ریکارڈ جب دستیاب ہوں)۔",
  "Name": "نام",
  "Email": "ای میل",
  "Role": "کردار",
  "Joined": "شمولیت",
  "Plan orders and screenshot verification results.": "پلان آرڈرز اور اسکرین شاٹ تصدیق کے نتائج۔",
  "Affiliates": "افیلی ایٹس",
  "Referral codes, clicks and earned commission.": "ریفرل کوڈز، کلکس اور حاصل شدہ کمیشن۔",
  "Code": "کوڈ",
  "Clicks": "کلکس",
  "Earned": "کمائی",
  "Affiliate program": "افیلی ایٹ پروگرام",
  "Share your referral link and earn commission on paid plans.": "اپنا ریفرل لنک شیئر کریں اور ادا شدہ پلانز پر کمیشن کمائیں۔",
  "Your referral link": "آپ کا ریفرل لنک",
  "Share this link. When someone signs up and pays, commission is recorded.": "یہ لنک شیئر کریں۔ جب کوئی سائن اپ کر کے ادائیگی کرے گا تو کمیشن ریکارڈ ہوگا۔",
  "Copy link": "لنک کاپی کریں",
  "Referral code": "ریفرل کوڈ",
  "Referral link": "ریفرل لنک",
  "Commission earned": "حاصل شدہ کمیشن",
  "Verified commission": "تصدیق شدہ کمیشن",
  "Conversion rate": "کنورژن ریٹ",
  "Conversions / clicks": "کنورژنز / کلکس",
  "Referral conversions": "ریفرل کنورژنز",
  "Orders attributed to your referral code.": "آپ کے ریفرل کوڈ سے منسوب آرڈرز۔",
  "Order amount": "آرڈر رقم",
  "Commission": "کمیشن",
  "No conversions yet. Share your link to start earning.": "ابھی کوئی کنورژن نہیں۔ کمائی شروع کرنے کے لیے اپنا لنک شیئر کریں۔",
  "No users found.": "کوئی صارف نہیں ملا۔",
  "No payments yet.": "ابھی کوئی ادائیگی نہیں۔",
  "No affiliates yet.": "ابھی کوئی افیلی ایٹ نہیں۔",
  "Referral link copied.": "ریفرل لنک کاپی ہو گیا۔"
};

const ATTRS = ['placeholder', 'title', 'aria-label'];
const originalText = new WeakMap();
const originalAttrs = new WeakMap();
let observer = null;

function currentLang() {
  return localStorage.getItem(STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

function skipNode(node) {
  const parent = node.parentElement;
  if (!parent) return true;
  const tag = parent.tagName;
  return tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE';
}

function translateNode(node) {
  const raw = node.nodeValue;
  if (!raw) return;
  const key = raw.trim();
  if (!key) return;
  const val = DICT[key];
  if (!val) return;
  if (!originalText.has(node)) originalText.set(node, raw);
  node.nodeValue = raw.replace(key, val);
}

function translateElementAttrs(el) {
  for (const attr of ATTRS) {
    const value = el.getAttribute(attr);
    if (!value) continue;
    const key = value.trim();
    const val = DICT[key];
    if (!val) continue;
    let store = originalAttrs.get(el);
    if (!store) { store = {}; originalAttrs.set(el, store); }
    if (!(attr in store)) store[attr] = value;
    el.setAttribute(attr, value.replace(key, val));
  }
}

function walk(root) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    if (!skipNode(root)) translateNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) translateElementAttrs(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(n) {
      if (n.nodeType === Node.ELEMENT_NODE && (n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.tagName === 'NOSCRIPT')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let n = walker.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) translateNode(n);
    else translateElementAttrs(n);
    n = walker.nextNode();
  }
}

function restoreAll() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
  let n = walker.nextNode();
  while (n) {
    if (originalText.has(n)) n.nodeValue = originalText.get(n);
    n = walker.nextNode();
  }
  document.querySelectorAll('[placeholder], [title], [aria-label]').forEach(el => {
    const store = originalAttrs.get(el);
    if (!store) return;
    for (const attr of Object.keys(store)) el.setAttribute(attr, store[attr]);
    originalAttrs.delete(el);
  });
}

function ensureFont() {
  if (document.getElementById(FONT_ID)) return;
  const link = document.createElement('link');
  link.id = FONT_ID;
  link.rel = 'stylesheet';
  link.href = FONT_HREF;
  document.head.appendChild(link);
}

function startObserver() {
  stopObserver();
  observer = new MutationObserver(mutations => {
    for (const m of mutations) {
      if (m.type === 'childList') {
        m.addedNodes.forEach(node => walk(node));
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

function stopObserver() {
  if (observer) { observer.disconnect(); observer = null; }
}

function updateToggle(btn) {
  const lang = currentLang();
  btn.textContent = lang === 'ur' ? 'English' : 'اردو';
  btn.setAttribute('aria-label', lang === 'ur' ? 'Switch to English' : 'Switch to Urdu');
  btn.lang = lang === 'ur' ? 'en' : 'ur';
}

function apply(lang) {
  stopObserver();
  const html = document.documentElement;
  if (lang === 'ur') {
    restoreAll();
    html.setAttribute('lang', 'ur');
    html.setAttribute('dir', 'rtl');
    ensureFont();
    walk(document.body);
    startObserver();
  } else {
    restoreAll();
    html.setAttribute('lang', 'en');
    html.removeAttribute('dir');
    stopObserver();
  }
  localStorage.setItem(STORAGE_KEY, lang);
  document.querySelectorAll('.lang-toggle').forEach(updateToggle);
  if (lang === 'ur') {
    const title = TITLES[document.title] || document.title;
    document.title = title;
  } else {
    const back = Object.keys(TITLES).find(k => TITLES[k] === document.title);
    if (back) document.title = back;
  }
}

function createToggle() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'lang-toggle';
  updateToggle(btn);
  btn.addEventListener('click', () => {
    apply(currentLang() === 'ur' ? 'en' : 'ur');
  });

  const navActions = document.querySelector('.nav-actions');
  const topbarRight = document.querySelector('.topbar-right');
  const topbar = document.querySelector('.app-topbar');
  if (navActions) {
    navActions.insertBefore(btn, navActions.firstChild);
  } else if (topbarRight) {
    topbarRight.insertBefore(btn, topbarRight.firstChild);
  } else if (topbar) {
    topbar.appendChild(btn);
  } else {
    btn.classList.add('floating');
    document.body.appendChild(btn);
  }
}

function init() {
  createToggle();
  const lang = currentLang();
  if (lang === 'ur') apply('ur');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}

export { apply as setLanguage, currentLang as getLanguage };
