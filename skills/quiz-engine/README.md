# quiz-engine

محرك الكويز اللي جوه [OS Lab](../../index.html) بقى skill: تقول لأي AI «اعمل quiz» على أي مادة،
يطلعلك تطبيق كويز بنفس المحرك — أنواع الأسئلة، الدرجات، شرح عربي ليه الإجابة غلط،
إجابة محفوظة لو خرجت ورجعت، ومثال بعد كل سؤال — لكن بتصميم جديد كل مرة.

- **[SKILL.md](SKILL.md)** — التعليمات اللي الـAI يقراها ويعمل بيها.
- **[demo/](demo/)** — كويز رياضيات متقطعة جاهز (31 سؤال، 50 درجة) اتعمل باتباع الـskill نفسه.
  [شغّله من هنا](https://alf-2006.github.io/os-lab/skills/quiz-engine/demo/).
- **[reference/](reference/)** — تطبيق كامل وبسيط الشكل، تنسخه وتغيّر الـUI.
- **[engine/](engine/)** — المحرك نفسه: `quiz-engine.js` + بلجن الجدولة.
- **[schema/](schema/quiz-bank.schema.json)** — شكل بنك الأسئلة، حقل بحقل.
- **[docs/](docs/question-types.md)** — كل نوع سؤال وطريقة تصحيحه، و[المسائل التفاعلية](docs/built-problems.md).

## تشغيله

الملفات ثابتة ومفيش build. محتاج سيرفر محلي عشان الـES modules:

```bash
cd skills/quiz-engine
python3 -m http.server 8000
# ثم افتح http://localhost:8000/demo/
```

## الاختبارات

```bash
node --test engine/quiz-engine.test.mjs
```
