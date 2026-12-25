/**
 * Lightweight local intent handling for the chat function.
 *
 * Rules only: no extra AI call, no vector search. Only clear conversational
 * messages and clearly unrelated questions are handled here. Every other
 * question, including all factual BIS and Indian Standards questions, goes to
 * the grounded RAG pipeline.
 */

export type LocalIntent =
  | 'greeting'
  | 'thanks'
  | 'farewell'
  | 'identity'
  | 'capabilities'
  | 'out_of_scope';

type IntentResponses = Record<string, string>;

const RESPONSES: Record<LocalIntent, IntentResponses> = {
  greeting: {
    en: "Hello! I am BIS SmartAssist's assistant. Ask me about Indian Standards (BIS), certification, or related procedures.",
    hi: 'नमस्ते! मैं BIS SmartAssist का सहायक हूँ। भारतीय मानक (BIS), प्रमाणन या उससे जुड़ी प्रक्रियाओं के बारे में मुझसे पूछें।',
    bn: 'নমস্কার! আমি BIS SmartAssist-এর সহায়ক। ভারতীয় মানদণ্ড (BIS), সার্টিফিকেশন বা সম্পর্কিত প্রক্রিয়া সম্পর্কে জিজ্ঞাসা করুন।',
    mr: 'नमस्कार! मी BIS SmartAssist चा सहाय्यक आहे. भारतीय मानके (BIS), प्रमाणीकरण किंवा संबंधित प्रक्रियांबद्दल मला विचारा.',
    ta: 'வணக்கம்! நான் BIS SmartAssist-இன் உதவியாளர். இந்தியத் தரநிலைகள் (BIS), சான்றிதழ் அல்லது தொடர்புடைய நடைமுறைகள் பற்றி என்னிடம் கேளுங்கள்.',
    te: 'నమస్కారం! నేను BIS SmartAssist సహాయకుడిని. భారతీయ ప్రమాణాలు (BIS), ధృవీకరణ లేదా సంబంధిత విధానాల గురించి నన్ను అడగండి.',
    gu: 'નમસ્તે! હું BIS SmartAssistનો સહાયક છું. ભારતીય ધોરણો (BIS), પ્રમાણન અથવા સંબંધિત પ્રક્રિયાઓ વિશે મને પૂછો.',
    kn: 'ನಮಸ್ಕಾರ! ನಾನು BIS SmartAssist ಸಹಾಯಕ. ಭಾರತೀಯ ಮಾನಕಗಳು (BIS), ಪ್ರಮಾಣೀಕರಣ ಅಥವಾ ಸಂಬಂಧಿತ ಕಾರ್ಯವಿಧಾನಗಳ ಬಗ್ಗೆ ನನ್ನನ್ನು ಕೇಳಿ.',
    ml: 'നമസ്കാരം! ഞാൻ BIS SmartAssist-ന്റെ സഹായി ആണ്. ഇന്ത്യൻ സ്റ്റാൻഡേർഡുകൾ (BIS), സർട്ടിഫിക്കേഷൻ അല്ലെങ്കിൽ അനുബന്ധ നടപടികൾ കുറിച്ച് എന്നോട് ചോദിക്കുക.',
    pa: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਮੈਂ BIS SmartAssist ਦਾ ਸਹਾਇਕ ਹਾਂ। ਭਾਰਤੀ ਮਾਨਕ (BIS), ਪ੍ਰਮਾਣੀਕਰਣ ਜਾਂ ਸੰਬੰਧਿਤ ਪ੍ਰਕਿਰਿਆਵਾਂ ਬਾਰੇ ਮੈਨੂੰ ਪੁੱਛੋ।',
    or: 'ନମସ୍କାର! ମୁଁ BIS SmartAssistର ସହାୟକ। ଭାରତୀୟ ମାନକ (BIS), ପ୍ରମାଣୀକରଣ କିମ୍ବା ସମ୍ପର୍କିତ ପ୍ରକ୍ରିୟା ବିଷୟରେ ମୋତେ ପଚାରନ୍ତୁ।',
    ur: 'السلام علیکم! میں BIS SmartAssist کا معاون ہوں۔ ہندوستانی معیارات (BIS)، سرٹیفیکیشن یا متعلقہ طریقہ کار کے بارے میں مجھ سے پوچھیں۔',
  },
  thanks: {
    en: 'You are welcome. Ask me anytime if you need more help with Indian Standards or BIS services.',
    hi: 'आपका स्वागत है। भारतीय मानक या BIS सेवाओं से जुड़ी कोई और मदद चाहिए तो कभी भी पूछें।',
    bn: 'আপনাকে স্বাগতম। ভারতীয় মানদণ্ড বা BIS পরিষেবা সম্পর্কে আরও সাহায্য দরকার হলে যেকোনো সময় জিজ্ঞাসা করুন।',
    mr: 'आपले स्वागत आहे. भारतीय मानके किंवा BIS सेवांबद्दल आणखी मदत हवी असल्यास कधीही विचारा.',
    ta: 'நல்வரவு. இந்தியத் தரநிலைகள் அல்லது BIS சேவைகள் குறித்து மேலும் உதவி தேவைப்பட்டால் எப்போதும் கேளுங்கள்.',
    te: 'మీకు స్వాగతం. భారతీయ ప్రమాణాలు లేదా BIS సేవల గురించి మరింత సహాయం కావాలంటే ఎప్పుడైనా అడగండి.',
    gu: 'તમારું સ્વાગત છે. ભારતીય ધોરણો કે BIS સેવાઓ વિશે વધુ મદદ જોઈએ તો ગમે ત્યારે પૂછો.',
    kn: 'ಸ್ವಾಗತ. ಭಾರತೀಯ ಮಾನಕಗಳು ಅಥವಾ BIS ಸೇವೆಗಳ ಬಗ್ಗೆ ಹೆಚ್ಚಿನ ಸಹಾಯ ಬೇಕಿದ್ದರೆ ಯಾವಾಗ ಬೇಕಾದರೂ ಕೇಳಿ.',
    ml: 'നിങ്ങളെ സ്വാഗതം ചെയ്യുന്നു. ഇന്ത്യൻ സ്റ്റാൻഡേർഡുകൾ അല്ലെങ്കിൽ BIS സേവനങ്ങളെക്കുറിച്ച് കൂടുതൽ സഹായം വേണമെങ്കിൽ എപ്പോൾ വേണമെങ്കിലും ചോദിക്കുക.',
    pa: 'ਤੁਹਾਡਾ ਸਵਾਗਤ ਹੈ। ਭਾਰਤੀ ਮਾਨਕ ਜਾਂ BIS ਸੇਵਾਵਾਂ ਬਾਰੇ ਹੋਰ ਮਦਦ ਚਾਹੀਦੀ ਹੋਵੇ ਤਾਂ ਕਦੇ ਵੀ ਪੁੱਛੋ।',
    or: 'ଆପଣଙ୍କୁ ସ୍ୱାଗତ। ଭାରତୀୟ ମାନକ କିମ୍ବା BIS ସେବା ବିଷୟରେ ଅଧିକ ସହାୟତା ଦରକାର ହେଲେ ଯେକୌଣସି ସମୟରେ ପଚାରନ୍ତୁ।',
    ur: 'آپ کا خیر مقدم ہے۔ ہندوستانی معیارات یا BIS خدمات کے بارے میں مزید مدد چاہیے تو کبھی بھی پوچھیں۔',
  },
  farewell: {
    en: 'Goodbye. Come back anytime you have a question about Indian Standards or BIS services.',
    hi: 'अलविदा। भारतीय मानक या BIS सेवाओं के बारे में कोई प्रश्न हो तो फिर आइए।',
    bn: 'বিদায়। ভারতীয় মানদণ্ড বা BIS পরিষেবা সম্পর্কে কোনো প্রশ্ন থাকলে আবার আসুন।',
    mr: 'पुन्हा भेटू. भारतीय मानके किंवा BIS सेवांबद्दल प्रश्न असल्यास पुन्हा या.',
    ta: 'போய் வருகிறேன். இந்தியத் தரநிலைகள் அல்லது BIS சேவைகள் பற்றி ஏதாவது கேள்வி இருந்தால் மீண்டும் வாருங்கள்.',
    te: 'వీడ్కోలు. భారతీయ ప్రమాణాలు లేదా BIS సేవల గురించి ఏవైనా ప్రశ్నలు ఉంటే మళ్లీ రండి.',
    gu: 'આવજો. ભારતીય ધોરણો કે BIS સેવાઓ વિશે કોઈ પ્રશ્ન હોય તો ફરી આવો.',
    kn: 'ವಿದಾಯ. ಭಾರತೀಯ ಮಾನಕಗಳು ಅಥವಾ BIS ಸೇವೆಗಳ ಬಗ್ಗೆ ಪ್ರಶ್ನೆ ಇದ್ದರೆ ಮತ್ತೆ ಬನ್ನಿ.',
    ml: 'വിട. ഇന്ത്യൻ സ്റ്റാൻഡേർഡുകൾ അല്ലെങ്കിൽ BIS സേവനങ്ങളെക്കുറിച്ച് എന്തെങ്കിലും ചോദ്യമുണ്ടെങ്കിൽ വീണ്ടും വരിക.',
    pa: 'ਅਲਵਿਦਾ। ਭਾਰਤੀ ਮਾਨਕ ਜਾਂ BIS ਸੇਵਾਵਾਂ ਬਾਰੇ ਕੋਈ ਸਵਾਲ ਹੋਵੇ ਤਾਂ ਦੁਬਾਰਾ ਆਉਣਾ।',
    or: 'ବିଦାୟ। ଭାରତୀୟ ମାନକ କିମ୍ବା BIS ସେବା ବିଷୟରେ କୌଣସି ପ୍ରଶ୍ନ ଥିଲେ ପୁଣି ଆସନ୍ତୁ।',
    ur: 'خدا حافظ۔ ہندوستانی معیارات یا BIS خدمات کے بارے میں کوئی سوال ہو تو دوبارہ آئیں۔',
  },
  identity: {
    en: "I am BIS SmartAssist's AI assistant, not an official BIS service. BIS SmartAssist is an independent academic project and is not affiliated with or endorsed by the Bureau of Indian Standards. I answer questions about Indian Standards (BIS), certification, and related procedures from the BIS SmartAssist knowledge base.",
    hi: 'मैं BIS SmartAssist का AI सहायक हूँ, आधिकारिक BIS सेवा नहीं। मैं BIS SmartAssist ज्ञान आधार से भारतीय मानक (BIS), प्रमाणन और उससे जुड़ी प्रक्रियाओं के प्रश्नों के उत्तर देता हूँ।',
    bn: 'আমি BIS SmartAssist-এর AI সহায়ক, অফিসিয়াল BIS পরিষেবা নই। আমি BIS SmartAssist জ্ঞানভাণ্ডার থেকে ভারতীয় মানদণ্ড (BIS), সার্টিফিকেশন এবং সম্পর্কিত প্রক্রিয়ার প্রশ্নের উত্তর দিই।',
    mr: 'मी BIS SmartAssist चा AI सहाय्यक आहे, अधिकृत BIS सेवा नाही. मी BIS SmartAssist ज्ञानकोशातून भारतीय मानके (BIS), प्रमाणीकरण आणि संबंधित प्रक्रियांच्या प्रश्नांची उत्तरे देतो.',
    ta: 'நான் BIS SmartAssist-இன் AI உதவியாளர்; அதிகாரப்பூர்வ BIS சேவை அல்ல. இந்தியத் தரநிலைகள் (BIS), சான்றிதழ் மற்றும் தொடர்புடைய நடைமுறைகள் பற்றிய கேள்விகளுக்கு BIS SmartAssist அறிவுத்தளத்திலிருந்து பதிலளிக்கிறேன்.',
    te: 'నేను BIS SmartAssist AI సహాయకుడిని, అధికారిక BIS సేవ కాదు. BIS SmartAssist జ్ఞాన స్థావరం నుండి భారతీయ ప్రమాణాలు (BIS), ధృవీకరణ మరియు సంబంధిత విధానాల ప్రశ్నలకు సమాధానం ఇస్తాను.',
    gu: 'હું BIS SmartAssistનો AI સહાયક છું, સત્તાવાર BIS સેવા નથી. હું BIS SmartAssist જ્ઞાનભંડોળમાંથી ભારતીય ધોરણો (BIS), પ્રમાણન અને સંબંધિત પ્રક્રિયાઓના પ્રશ્નોના જવાબ આપું છું.',
    kn: 'ನಾನು BIS SmartAssist AI ಸಹಾಯಕ, ಅಧಿಕೃತ BIS ಸೇವೆಯಲ್ಲ. BIS SmartAssist ಜ್ಞಾನಕೋಶದಿಂದ ಭಾರತೀಯ ಮಾನಕಗಳು (BIS), ಪ್ರಮಾಣೀಕರಣ ಮತ್ತು ಸಂಬಂಧಿತ ಕಾರ್ಯವಿಧಾನಗಳ ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರಿಸುತ್ತೇನೆ.',
    ml: 'ഞാൻ BIS SmartAssist-ന്റെ AI സഹായി ആണ്, ഔദ്യോഗിക BIS സേവനമല്ല. BIS SmartAssist വിജ്ഞാനകോശത്തിൽ നിന്ന് ഇന്ത്യൻ സ്റ്റാൻഡേർഡുകൾ (BIS), സർട്ടിഫിക്കേഷൻ, അനുബന്ധ നടപടികൾ എന്നിവയെക്കുറിച്ചുള്ള ചോദ്യങ്ങൾക്ക് ഞാൻ ഉത്തരം നൽകുന്നു.',
    pa: 'ਮੈਂ BIS SmartAssist ਦਾ AI ਸਹਾਇਕ ਹਾਂ, ਅਧਿਕਾਰਕ BIS ਸੇਵਾ ਨਹੀਂ। ਮੈਂ BIS SmartAssist ਗਿਆਨ ਅਧਾਰ ਤੋਂ ਭਾਰਤੀ ਮਾਨਕ (BIS), ਪ੍ਰਮਾਣੀਕਰਣ ਅਤੇ ਸੰਬੰਧਿਤ ਪ੍ਰਕਿਰਿਆਵਾਂ ਦੇ ਸਵਾਲਾਂ ਦੇ ਜਵਾਬ ਦਿੰਦਾ ਹਾਂ।',
    or: 'ମୁଁ BIS SmartAssistର AI ସହାୟକ, ସରକାରୀ BIS ସେବା ନୁହେଁ। ମୁଁ BIS SmartAssist ଜ୍ଞାନଭଣ୍ଡାରରୁ ଭାରତୀୟ ମାନକ (BIS), ପ୍ରମାଣୀକରଣ ଏବଂ ସମ୍ପର୍କିତ ପ୍ରକ୍ରିୟାର ପ୍ରଶ୍ନର ଉତ୍ତର ଦିଏ।',
    ur: 'میں BIS SmartAssist کا AI معاون ہوں، سرکاری BIS خدمت نہیں۔ میں BIS SmartAssist علمی ذخیرے سے ہندوستانی معیارات (BIS)، سرٹیفیکیشن اور متعلقہ طریقہ کار کے سوالات کے جواب دیتا ہوں۔',
  },
  capabilities: {
    en: 'I can help with Indian Standards (BIS), certification, registration, labelling, and related procedures. Ask a specific question, and I will answer from the BIS SmartAssist knowledge base with sources when they are available.',
    hi: 'मैं भारतीय मानक (BIS), प्रमाणन, पंजीकरण, लेबलिंग और उससे जुड़ी प्रक्रियाओं में मदद कर सकता हूँ। कोई विशेष प्रश्न पूछें; उत्तर BIS SmartAssist ज्ञान आधार से स्रोतों के साथ दिया जाएगा।',
    bn: 'আমি ভারতীয় মানদণ্ড (BIS), সার্টিফিকেশন, নিবন্ধন, লেবেলিং এবং সম্পর্কিত প্রক্রিয়ায় সাহায্য করতে পারি। একটি নির্দিষ্ট প্রশ্ন করুন; উপলব্ধ সূত্রসহ BIS SmartAssist জ্ঞানভাণ্ডার থেকে উত্তর দেব।',
    mr: 'मी भारतीय मानके (BIS), प्रमाणीकरण, नोंदणी, लेबलिंग आणि संबंधित प्रक्रियांमध्ये मदत करू शकतो. विशिष्ट प्रश्न विचारा; उपलब्ध स्रोतांसह BIS SmartAssist ज्ञानकोशातून उत्तर दिले जाईल.',
    ta: 'இந்தியத் தரநிலைகள் (BIS), சான்றிதழ், பதிவு, லேபிளிங் மற்றும் தொடர்புடைய நடைமுறைகளில் நான் உதவ முடியும். ஒரு குறிப்பிட்ட கேள்வியைக் கேளுங்கள்; கிடைக்கும் ஆதாரங்களுடன் BIS SmartAssist அறிவுத்தளத்திலிருந்து பதிலளிக்கிறேன்.',
    te: 'భారతీయ ప్రమాణాలు (BIS), ధృవీకరణ, నమోదు, లేబెలింగ్ మరియు సంబంధిత విధానాలలో నేను సహాయం చేయగలను. ఒక నిర్దిష్ట ప్రశ్న అడగండి; లభ్యమయ్యే ఆధారాలతో BIS SmartAssist జ్ఞాన స్థావరం నుండి సమాధానం ఇస్తాను.',
    gu: 'હું ભારતીય ધોરણો (BIS), પ્રમાણન, નોંધણી, લેબલિંગ અને સંબંધિત પ્રક્રિયાઓમાં મદદ કરી શકું છું. ચોક્કસ પ્રશ્ન પૂછો; ઉપલબ્ધ સ્રોતો સાથે BIS SmartAssist જ્ઞાનભંડોળમાંથી જવાબ આપીશ.',
    kn: 'ಭಾರತೀಯ ಮಾನಕಗಳು (BIS), ಪ್ರಮಾಣೀಕರಣ, ನೋಂದಣಿ, ಲೇಬಲಿಂಗ್ ಮತ್ತು ಸಂಬಂಧಿತ ಕಾರ್ಯವಿಧಾನಗಳಲ್ಲಿ ನಾನು ಸಹಾಯ ಮಾಡಬಲ್ಲೆ. ನಿರ್ದಿಷ್ಟ ಪ್ರಶ್ನೆ ಕೇಳಿ; ಲಭ್ಯವಿರುವ ಮೂಲಗಳೊಂದಿಗೆ BIS SmartAssist ಜ್ಞಾನಕೋಶದಿಂದ ಉತ್ತರಿಸುತ್ತೇನೆ.',
    ml: 'ഇന്ത്യൻ സ്റ്റാൻഡേർഡുകൾ (BIS), സർട്ടിഫിക്കേഷൻ, രജിസ്ട്രേഷൻ, ലേബലിംഗ്, അനുബന്ധ നടപടികൾ എന്നിവയിൽ എനിക്ക് സഹായിക്കാം. ഒരു നിർദ്ദിഷ്ട ചോദ്യം ചോദിക്കുക; ലഭ്യമായ സ്രോതസ്സുകളോടെ BIS SmartAssist വിജ്ഞാനകോശത്തിൽ നിന്ന് ഉത്തരം നൽകും.',
    pa: 'ਮੈਂ ਭਾਰਤੀ ਮਾਨਕ (BIS), ਪ੍ਰਮਾਣੀਕਰਣ, ਰਜਿਸਟ੍ਰੇਸ਼ਨ, ਲੇਬਲਿੰਗ ਅਤੇ ਸੰਬੰਧਿਤ ਪ੍ਰਕਿਰਿਆਵਾਂ ਵਿੱਚ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ। ਕੋਈ ਖਾਸ ਸਵਾਲ ਪੁੱਛੋ; ਉਪਲਬਧ ਸਰੋਤਾਂ ਨਾਲ BIS SmartAssist ਗਿਆਨ ਅਧਾਰ ਤੋਂ ਜਵਾਬ ਦਿਆਂਗਾ।',
    or: 'ମୁଁ ଭାରତୀୟ ମାନକ (BIS), ପ୍ରମାଣୀକରଣ, ପଞ୍ଜୀକରଣ, ଲେବଲିଂ ଏବଂ ସମ୍ପର୍କିତ ପ୍ରକ୍ରିୟାରେ ସହାୟତା କରିପାରିବି। ଏକ ନିର୍ଦ୍ଦିଷ୍ଟ ପ୍ରଶ୍ନ ପଚାରନ୍ତୁ; ଉପଲବ୍ଧ ସ୍ରୋତ ସହିତ BIS SmartAssist ଜ୍ଞାନଭଣ୍ଡାରରୁ ଉତ୍ତର ଦେବି।',
    ur: 'میں ہندوستانی معیارات (BIS)، سرٹیفیکیشن، رجسٹریشن، لیبلنگ اور متعلقہ طریقہ کار میں مدد کر سکتا ہوں۔ کوئی مخصوص سوال پوچھیں؛ دستیاب ذرائع کے ساتھ BIS SmartAssist علمی ذخیرے سے جواب دوں گا۔',
  },
  out_of_scope: {
    en: 'I can only help with Indian Standards (BIS), certification, and related topics. Please ask me a question in that area.',
    hi: 'मैं केवल भारतीय मानक (BIS), प्रमाणन और उससे जुड़े विषयों में मदद कर सकता हूँ। कृपया इसी विषय में प्रश्न पूछें।',
    bn: 'আমি কেবল ভারতীয় মানদণ্ড (BIS), সার্টিফিকেশন এবং সম্পর্কিত বিষয়ে সাহায্য করতে পারি। অনুগ্রহ করে সেই বিষয়ে একটি প্রশ্ন করুন।',
    mr: 'मी केवळ भारतीय मानके (BIS), प्रमाणीकरण आणि संबंधित विषयांमध्ये मदत करू शकतो. कृपया त्या विषयातील प्रश्न विचारा.',
    ta: 'நான் இந்தியத் தரநிலைகள் (BIS), சான்றிதழ் மற்றும் தொடர்புடைய தலைப்புகளில் மட்டுமே உதவ முடியும். அந்தப் பகுதியில் ஒரு கேள்வியைக் கேளுங்கள்.',
    te: 'నేను భారతీయ ప్రమాణాలు (BIS), ధృవీకరణ మరియు సంబంధిత అంశాలలో మాత్రమే సహాయం చేయగలను. దయచేసి ఆ విభాగంలో ప్రశ్న అడగండి.',
    gu: 'હું ફક્ત ભારતીય ધોરણો (BIS), પ્રમાણન અને સંબંધિત વિષયોમાં જ મદદ કરી શકું છું. કૃપા કરીને તે વિષયમાં પ્રશ્ન પૂછો.',
    kn: 'ನಾನು ಭಾರತೀಯ ಮಾನಕಗಳು (BIS), ಪ್ರಮಾಣೀಕರಣ ಮತ್ತು ಸಂಬಂಧಿತ ವಿಷಯಗಳಲ್ಲಿ ಮಾತ್ರ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ. ದಯವಿಟ್ಟು ಆ ಕ್ಷೇತ್ರದಲ್ಲಿ ಪ್ರಶ್ನೆ ಕೇಳಿ.',
    ml: 'ഇന്ത്യൻ സ്റ്റാൻഡേർഡുകൾ (BIS), സർട്ടിഫിക്കേഷൻ, അനുബന്ധ വിഷയങ്ങൾ എന്നിവയിൽ മാത്രമേ എനിക്ക് സഹായിക്കാൻ കഴിയൂ. ദയവായി ആ മേഖലയിൽ ഒരു ചോദ്യം ചോദിക്കുക.',
    pa: 'ਮੈਂ ਸਿਰਫ਼ ਭਾਰਤੀ ਮਾਨਕ (BIS), ਪ੍ਰਮਾਣੀਕਰਣ ਅਤੇ ਸੰਬੰਧਿਤ ਵਿਸ਼ਿਆਂ ਵਿੱਚ ਹੀ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ। ਕਿਰਪਾ ਕਰਕੇ ਉਸ ਖੇਤਰ ਵਿੱਚ ਸਵਾਲ ਪੁੱਛੋ।',
    or: 'ମୁଁ କେବଳ ଭାରତୀୟ ମାନକ (BIS), ପ୍ରମାଣୀକରଣ ଏବଂ ସମ୍ପର୍କିତ ବିଷୟରେ ସହାୟତା କରିପାରିବି। ଦୟାକରି ସେହି କ୍ଷେତ୍ରରେ ପ୍ରଶ୍ନ ପଚାରନ୍ତୁ।',
    ur: 'میں صرف ہندوستانی معیارات (BIS)، سرٹیفیکیشن اور متعلقہ موضوعات میں مدد کر سکتا ہوں۔ براہ کرم اسی شعبے میں سوال پوچھیں۔',
  },
};

export function localIntentResponse(intent: LocalIntent, language: string): string {
  const responses = RESPONSES[intent];
  return responses[language] ?? responses.en;
}

export function normalizeIntentText(message: string): string {
  return message
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ')
    .toLowerCase()
    .replace(/[,.!?।;:~…"“”؟]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const GREETING_PATTERNS: RegExp[] = [
  /^(?:hi+|hello+|helo+|hey+|hlo+|namaste|namaskar|namaskaram|vanakkam|vanakam|salaam|salam|assalam(?:u)? alaikum|sat sri akal|adaab|greetings|good (?:morning|afternoon|evening|day))(?: (?:there|ji|mitra|manakmitra|manak mitra|smartassist|smart assist|bis smartassist|bis smart assist|assistant|bot|friend))*$/,
  /^(?:hi+|hello+|helo+|hey+|namaste|namaskar|vanakkam|good (?:morning|afternoon|evening|day))(?: (?:there|ji|mitra|manakmitra|manak mitra|smartassist|smart assist|bis smartassist|bis smart assist|assistant|bot|friend))* (?:how are you|how r u|how are u|how is your day|how's it going|how is it going|what's up|whats up|hope you are well|hope you're well)$/,
  /^(?:how are you|how r u|how are u|how is your day|how's it going|how is it going|what's up|whats up|hope you are well|hope you're well)$/,
  /^(?:नमस्ते|नमस्कार|हैलो|हाय|हेलो|सुप्रभात|शुभ संध्या|शुभ प्रभात|राम राम|सलाम)(?: (?:जी|मित्र|मनकमित्र|सहायक))*$/,
  /^(?:नमस्ते|नमस्कार|हैलो|हाय|हेलो)(?: (?:जी|मित्र|मनकमित्र|सहायक))* (?:कैसे हो|कैसी हो|कैसे हैं|कैसी हैं|क्या हाल है|क्या हाल चाल है|आप कैसे हैं|तुम कैसे हो)$/,
  /^(?:कैसे हो|कैसी हो|कैसे हैं|कैसी हैं|क्या हाल है|क्या हाल चाल है|आप कैसे हैं|तुम कैसे हो)$/,
  /^(?:வணக்கம்|வணக்கம|ஹலோ|ஹாய்|வணக்கம் மித்ரா|வணக்கம் மனக் மித்ரா)(?: (?:மித்ரா|நண்பா|நண்பரே))*$/,
  /^(?:வணக்கம்|வணக்கம|ஹலோ|ஹாய்)(?: (?:மித்ரா|நண்பா|நண்பரே))* (?:எப்படி இருக்கிறீர்கள்|எப்படி இருக்கீங்க|எப்படி இருக்கிறாய்|நலமா)$/,
  /^(?:எப்படி இருக்கிறீர்கள்|எப்படி இருக்கீங்க|எப்படி இருக்கிறாய்|நலமா)$/,
];

const THANKS_PATTERNS: RegExp[] = [
  /^(?:(?:many )?thanks(?: (?:a lot|so much|again|a ton|a lot for the help))?|thank ?(?:you|u)(?: (?:so much|very much|a lot|again))?|thankyou|thnx|thx|ty|tq|appreciate it|much appreciated|dhanyavaad|dhanyavad|dhanyawad|shukriya|shukria|nandri(?: (?:romba|mikka))?|romba nandri|mikka nandri)(?: (?:for (?:the|your|this|that)? ?(?:help|answer|info|information|explanation|guidance|support|reply|response)))?$/,
  /^(?:धन्यवाद|शुक्रिया|बहुत धन्यवाद|बहुत शुक्रिया|थैंक्यू|थैंक्स)(?: (?:जी|आपका|मदद के लिए|जानकारी के लिए|उत्तर के लिए))?$/,
  /^(?:मदद|जानकारी|उत्तर) के लिए (?:धन्यवाद|शुक्रिया)$/,
  /^(?:நன்றி|நன்றிகள்|மிக்க நன்றி|ரொம்ப நன்றி|நன்றி மிக்க|நன்றி ரொம்ப|தேங்க்ஸ்|தேங்க் யூ)(?: (?:உதவிக்கு|தகவலுக்கு|பதிலுக்கு))?$/,
];

const FAREWELL_PATTERNS: RegExp[] = [
  /^(?:bye+|good ?bye|goodbye|see (?:you|ya|u)|see ya|cya|take care|have a (?:nice|good|great) (?:day|one)|good night|goodnight|ok(?:ay)? bye|bye bye|alvida|phir milenge|milte hain|poi varugiren|paathukalam)$/,
  /^(?:अलविदा|फिर मिलेंगे|मिलते हैं|शुभ रात्रि|शुभ रात|बाय|गुड नाइट)$/,
  /^(?:பிரியாவிடை|மீண்டும் சந்திப்போம்|போய் வருகிறேன்|நல்ல இரவு|குட் நைட்|பை|பாய்)$/,
];

const IDENTITY_PATTERNS: RegExp[] = [
  /^(?:(?:can you )?tell me )?(?:who are you|what are you|who r u|what r u|(?:what's|what is) your name|your name(?: please)?|who made you|who created you|who built you|who developed you|are you (?:a |an )?(?:bot|robot|ai|human|real person|person|chatbot|assistant)|introduce yourself|tell me about yourself|what should i call you|what can i call you)(?: (?:please|ji|manakmitra|mitra|smartassist|smart assist|bis smartassist|bis smart assist|assistant))?$/,
  /^(?:(?:क्या )?(?:आप|तुम|तू) (?:कौन (?:हो|हैं|है)|क्या (?:हो|हैं|है))|(?:आपका|तुम्हारा|तेरा) नाम (?:क्या )?(?:है|हो)|(?:आप|तुम)(?:को|का)? (?:किसने )?बनाया|(?:आप|तुम) (?:ai|एआई|बॉट|इंसान|रोबोट) (?:हो|हैं|है)|अपने बारे में (?:बताओ|बताइए))(?:(?: जी| प्लीज़))?$/,
  /^(?:(?:நீ|நீங்கள்) யாரு?|யாரு? (?:நீ|நீங்கள்)|(?:உன்|உங்கள்) பெயர் (?:என்ன|எது)|(?:உன்னை|உங்களை) யார் (?:உருவாக்கியது|செய்தது)|(?:நீ|நீங்கள்) (?:ஒரு )?(?:பாட்|ரோபோ|ai|ஏஐ|மனிதன்|சாட்பாட்)(?: ஆ| ஆர்)?|உங்களை ?ப்? ?பற்றி (?:சொல்லுங்கள்|சொல்லுங்க|கூறுங்கள்)|உன்னை ?ப்? ?பற்றி (?:சொல்|சொல்லு))(?:(?: நண்பா| நண்பரே))?$/,
];

const CAPABILITY_PATTERNS: RegExp[] = [
  /^(?:so )?(?:what can you do|what can u do|what do you do|how can (?:you|u) (?:help(?: me)?|assist(?: me)?)|what can i ask(?: you)?|what (?:topics?|questions?) (?:can i ask|do you (?:cover|answer|support)|are supported)|what do you know|what is (?:manak ?mitra|bis ?smart ?assist|smart ?assist|this (?:app|assistant|chatbot))|what's (?:manak ?mitra|bis ?smart ?assist|smart ?assist)|(?:tell me )?about (?:manak ?mitra|bis ?smart ?assist|smart ?assist)|what does (?:manak ?mitra|bis ?smart ?assist|smart ?assist) do|what can (?:manak ?mitra|bis ?smart ?assist|smart ?assist) do|how does (?:this|manak ?mitra|bis ?smart ?assist|smart ?assist|the assistant) work|what services can you provide|what help can you (?:give|provide)|what can this assistant do|what are your (?:capabilities|features)|what is your scope)(?: (?:please|here|for me))?$/,
  /^(?:(?:तुम|आप) (?:क्या कर सकते (?:हो|हैं)|क्या कर सकती हो|कैसे (?:मदद|सहायता) कर सकते (?:हो|हैं)|किस चीज़ में मदद कर सकते (?:हो|हैं))|(?:मैं|हम) (?:आपसे|तुमसे) क्या (?:पूछ सकता हूँ|पूछ सकते हैं|पूछें)|(?:तुम्हें|आपको) क्या आता है|मनक ?मित्र (?:क्या है|क्या करता है)|मनक ?मित्र के बारे में (?:बताओ|बताइए)|(?:आप|तुम) क्या क्या कर सकते (?:हो|हैं)|(?:आपकी|तुम्हारी) (?:क्षमताएं|सुविधाएं) क्या हैं)$/,
  /^(?:(?:நீ|நீங்கள்|உன்னால்|உங்களால்) (?:என்ன செய்ய முடியும்|என்ன என்ன செய்ய முடியும்|எப்படி உதவ முடியும்|எதில் உதவ முடியும்)|என்ன கேட்க முடியும்|என்னென்ன கேட்கலாம்|என்ன கேள்விகள் கேட்கலாம்|மனக் ?மித்ரா (?:என்றால் என்ன|என்ன செய்யும்|என்ன)|மனக் ?மித்ரா பற்றி (?:சொல்லுங்கள்|சொல்லுங்க|தெரிவிக்கவும்)|(?:உங்கள்|உன்) (?:திறன்கள்|வசதிகள்) என்ன|என்ன உதவி செய்ய முடியும்)$/,
];

const OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  /\b(?:capital (?:city )?of|president of|prime minister of|who won|who is the (?:ceo|president|prime minister|actor|actress|singer|player) of|weather|forecast|temperature in|cricket|ipl|football|soccer|tennis|hockey|match score|score of|bollywood|hollywood|movie|movies|film|cinema|song|songs|lyrics|recipe|how to cook|cook |joke|funny|poem|poetry|story|novel|horoscope|astrology|zodiac|stock (?:price|market)|share (?:price|market)|bitcoin|crypto(?:currency)?|nft|forex|election|elections|politics|political|dating|girlfriend|boyfriend|travel|hotel|flight|train (?:ticket|schedule)|book a ticket|homework|essay|write (?:a|an|me) (?:poem|story|essay|code|program|email|letter|song)|translate (?:this|the|into)|solve (?:this|the|for)|python|javascript|java code|sql|html|css|planet|history of|religion|god|movie review|restaurant|food delivery|amazon|flipkart|netflix|instagram|facebook|whatsapp|youtube|tiktok|birthday|love letter|dream meaning)\b/,
  /\b\d+ ?(?:[+*/x×÷-]|plus|minus|times|divided by) ?\d+\b/,
  /(?:राजधानी|राष्ट्रपति|प्रधानमंत्री|मौसम|क्रिकेट|फुटबॉल|फिल्म|सिनेमा|गाना|गीत|कविता|कहानी|चुटकुला|मजाक|रेसिपी|खाना कैसे|शेयर बाजार|बिटकॉइन|क्रिप्टो|राजनीति|चुनाव|मैच|स्कोर|राशिफल|ज्योतिष|यात्रा|होटल|टिकट|समाचार|खबर|गर्लफ्रेंड|बॉयफ्रेंड|जन्मदिन|निबंध|होमवर्क|गणित)/,
  /(?:தலைநகரம்|குடியரசுத் தலைவர்|பிரதமர்|வானிலை|கிரிக்கெட்|கால்பந்து|திரைப்படம்|படம்|பாடல்|பாட்டு|கவிதை|கதை|நகைச்சுவை|ஜோக்|சமையல்|செய்முறை|பங்குச் சந்தை|பங்குச்சந்தை|பிட்காயின்|கிரிப்டோ|அரசியல்|தேர்தல்|மேட்ச்|ஸ்கோர்|ராசிபலன்|ஜோதிடம்|பயணம்|ஹோட்டல்|டிக்கெட்|செய்தி|காதல்|பிறந்தநாள்|கட்டுரை|கணக்கு|பாடம்)/,
];

const DOMAIN_PATTERNS: RegExp[] = [
  /\b(?:bis|bureau of indian standards|indian standards?|isi|hallmark|hallmarking|certif\w*|registration|licen[cs]e|compliance|standards?|quality control|qco|scheme|product|manufactur\w*|testing|test report|laborator\w*|lab|form [a-z]+ ?\d|manak ?mitra|bis ?smart ?assist|smart ?assist|foreign manufacturer|marking|import|export|sample|audit|inspection|complaint|consumer|safety|label\w*|packag\w*|procedure|application|apply|renewal|renew|penalty|fees?|timeline|documents?|battery|helmet|cement|steel|toys?|electronics?|food|water|pipe|wire|cable|paint|mask|sanitizer|cookware|pressure cooker|furniture|footwear|leather|textile|garment|chemical|fertilizer|pesticide|automobile|tyre|tire|glass|paper|solar|led|bulb|fan|mixer|grinder|appliance|mobile|charger|adapter|switch|socket|plug|motor|pump|valve|fitting|cylinder|lpg|gas stove|stove|lock|door|hardware|tool|machine|equipment|instrument|quality)\b/,
  /(?:मानक|प्रमाणन|प्रमाणपत्र|बीआईएस|हॉलमार्क|लाइसेंस|पंजीकरण|गुणवत्ता|नियम|प्रक्रिया|उत्पाद|परीक्षण|लेबल)/,
  /(?:தரநிலை|தரம்|சான்றிதழ்|பதிவு|உரிமம்|ஹால்மார்க்|பிஐஎஸ்|பொருள்|தயாரிப்பு|சோதனை|விதிமுறை|நடைமுறை)/,
];

const FOLLOW_UP_PATTERNS: RegExp[] = [
  /^(?:and|also|so|then|but|ok(?:ay)?|well|what about|how about|what else|anything else|more|tell me more|explain (?:more|that|it|this|again)|why|how so|how|its|it|it's|that|this|those|these|they|them|their|the same|same|continue|go on|elaborate|(?:can|could|would) you (?:explain|tell me) more|please (?:explain|tell me) more)\b/,
  /^(?:why|how|when|where|really)(?: (?:is that|so|not))?$/,
  /(?:^| )(?:और|फिर|उसका|उसकी|उसके|इसका|इसकी|इसके|यह|वह|वे|और बताएं|और बताओ|और जानकारी|थोड़ा और|विस्तार|विस्तार से|ऐसा क्यों)(?: |$)/,
  /(?:^| )(?:மேலும்|விரிவாக|விரிவாக்க|அதன்|அதனுடைய|இதன்|இதனுடைய|இது|அது|அவை|அவற்றின்|தொடர்ந்து|இன்னும்|கூடுதலாக|விளக்கவும்|ஏன்)(?: |$)/,
];

function matchesAny(patterns: RegExp[], text: string): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

function stripLeadingGreeting(text: string): string {
  return text.replace(/^(?:hi+|hello+|helo+|hey+|namaste|namaskar|vanakkam) /, '');
}

export function detectOutOfScope(message: string): boolean {
  const text = normalizeIntentText(message);
  if (!text) return false;
  if (!matchesAny(OUT_OF_SCOPE_PATTERNS, text)) return false;
  // Never redirect if the message mentions the supported domain.
  if (matchesAny(DOMAIN_PATTERNS, text)) return false;
  return true;
}

/**
 * Returns a local intent for clear conversational messages and clearly
 * unrelated questions. Returns null for everything else so the RAG pipeline
 * handles the message.
 */
export function detectLocalIntent(message: string): LocalIntent | null {
  const text = normalizeIntentText(message);
  if (!text) return null;
  const candidates = [text];
  const stripped = stripLeadingGreeting(text);
  if (stripped && stripped !== text) candidates.push(stripped);

  for (const candidate of candidates) {
    if (matchesAny(CAPABILITY_PATTERNS, candidate)) return 'capabilities';
  }
  for (const candidate of candidates) {
    if (matchesAny(IDENTITY_PATTERNS, candidate)) return 'identity';
  }
  for (const candidate of candidates) {
    if (matchesAny(GREETING_PATTERNS, candidate)) return 'greeting';
  }
  for (const candidate of candidates) {
    if (matchesAny(THANKS_PATTERNS, candidate)) return 'thanks';
  }
  for (const candidate of candidates) {
    if (matchesAny(FAREWELL_PATTERNS, candidate)) return 'farewell';
  }
  if (detectOutOfScope(message)) return 'out_of_scope';
  return null;
}

/** True when the message likely depends on the previous turn. */
export function isContextualFollowUp(message: string): boolean {
  const text = normalizeIntentText(message);
  if (!text) return false;
  return matchesAny(FOLLOW_UP_PATTERNS, text);
}

/**
 * Adds the previous user question to the retrieval query for follow-up
 * questions, so vector search finds the right topic. Returns the plain message
 * when the message is not a follow-up or no usable history exists.
 */
export function buildRetrievalQuery(
  message: string,
  history: Array<{ role: 'user' | 'model'; text: string }>,
): string {
  if (!isContextualFollowUp(message)) return message;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const entry = history[index];
    if (!entry || entry.role !== 'user') continue;
    const previous = entry.text.trim();
    if (!previous || detectLocalIntent(previous) !== null) return message;
    const combined = `${previous.slice(0, 800)}\n${message.slice(0, 600)}`;
    return combined.length > 1400 ? combined.slice(0, 1400) : combined;
  }
  return message;
}
