import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  cleanStudyGuideSource,
  parseLatexMath,
  parseMermaidFlowchart,
  parseStudyGuide,
} from '@/engine/studyGuide';
import { StudyGuideRenderer } from '@/components/chapter/StudyGuideRenderer';

const SAMPLE_CHATGPT_GUIDE = `# **Module 1 — Introduction to Cloud Computing**

نبدأ من الصفر

أهمية كاملة في الامتحان

## **1. يعني إيه Cloud Computing؟**

> A model for enabling ubiquitous, convenient, on-demand network access to a shared pool of configurable computing resources.

\`Provider = Provides services\`

معادلة وسط الكلام: \\\\(E = mc^2\\\\)

\\\\[ \\sum\\_{i=1}^{n} i = \\frac{n(n+1)}{2} \\\\]

## **2. Essential Cloud Characteristics**

من أهم أجزاء Module 1

1. On-demand self-service
2. Broad network access
3. The five essential characteristics are: **On-demand self-service, Broad network access.**

## **4. Cloud Service Models**

احتمال كبير في Choose وWritten وComplete

| Statement | Answer |
| --------- | ------ |
| Self-service requires human interaction. | False |
| Virtualization enables resource pooling. | True |

## **7. أهم أسئلة Module 1 المتكررة**

دي أفكار موجودة فعلًا في بنك الأسئلة.&#x20;

Chapter 1(1).md

MCQ \\_Review 1\\_ Solved (1).pdf

## **8. Written — إجابات جاهزة بالإنجليزي**

**Q1. List the essential characteristics of Cloud Computing.**

1. On-demand self-service.
2. Broad network access.

   &#x20;Copy

## **9. أخطر الفروق اللي ممكن توقعك**

**1. Characteristics vs Benefits**

- 5 Characteristics.
- 10 Benefits.

## **System Monitor**

CPU Usage

**32%**

RAM Usage

**64%**

Storage

**48%**

## **عرض خطوات متصلة**

1. **تحليل الطلب**

   تحديد المشكلة والمتطلبات.
2. **التنفيذ**

   بناء الحل ومعالجة الحالات المختلفة.

رابط تجريبي: [GitHub](https://github.com?utm_source=chatgpt.com)

## **اختبار تثبيت سريع — Module 1**

**2 Questions**

0/2 answered

**1. A consumer provisions computing resources automatically without human interaction. This is:**

Rapid elasticity

On-demand self-service

Measured service

Resource pooling

**2. Adding RAM to an existing server is:**

Horizontal scaling

Vertical scaling

Resource pooling

Rapid elasticity

صحح إجاباتي
`;

const SAMPLE_CLAUDE_AND_GEMINI = `# عنوان H1
#### عنوان H4

**عريض** · *مائل* · ***عريض ومائل*** · ~~مشطوب~~ · **\`كود عريض\`**

السعر يبدأ من $50 ويصل إلى $150 شهرياً بدون تفعيل المعادلات.

معادلة مضمّنة: $O(n \\log n)$ و $\\theta = \\frac{\\pi}{4}$

$$f(x) = \\begin{cases} x^2 & \\text{if } x \\ge 0 \\\\ -x & \\text{if } x < 0 \\end{cases}$$

<kbd>Ctrl</kbd> + <kbd>C</kbd> · H<sub>2</sub>O · x<sup>2</sup>

سطر أول\\
سطر تاني بعد كسر سطر

- نقطة رئيسية
  - فرعية
    - فرعية أعمق

* [x] مهمة مكتملة
* [ ] مهمة قيد التنفيذ

> ⚠️ **تحذير:** مثال على تحذير.

> [!NOTE]
> تنبيه بأسلوب GitHub.

> اقتباس عادي
> > اقتباس متداخل
> - قائمة داخل اقتباس

| المعيار | الخيار أ | الخيار ب | الحالة |
|:---|:---:|---:|:---:|
| **دعم Pipes** | \`A | B\` | \`C && D\` | ✅ |

\`\`\`diff
- const timeout = 1000;
+ const timeout = 5000;
\`\`\`

\`\`\`mermaid
flowchart LR
  A[Start] --> B{Valid?}
  B -->|Yes| C[Save]
  B -->|No| D[Error]
\`\`\`

<details>
<summary>اضغط للتفاصيل</summary>
محتوى مخفي داخل التفاصيل
</details>

**س1: أي بروتوكول يضمن وصول الحزم بالترتيب الصحيح؟**

* A) UDP
* B) **TCP**
* C) ICMP
* D) ARP

> **الإجابة:** \`B\` — لأن TCP يعتمد على المصافحة الثلاثية.

رابط مباشر: [Example](https://www.google.com/search?q=https://example.com/test) مع حاشية[^1].

[^1]: نص الحاشية السفلية.
`;

describe('StudyGuide multi-platform parser & unified renderer (ChatGPT / Gemini / Claude)', () => {
  it('cleans HTML space entities and leaked Copy UI artifacts', () => {
    const cleaned = cleanStudyGuideSource('Hello.&#x20;\n   &#x20;Copy\nWorld');
    expect(cleaned).not.toContain('&#x20;');
    expect(cleaned).not.toContain('Copy');
    expect(cleaned).toContain('Hello.');
    expect(cleaned).toContain('World');
  });

  it('parses ChatGPT multi-badges, citations, math, metrics, timeline steps, Q&A, and unlabelled quizzes', () => {
    const blocks = parseStudyGuide(SAMPLE_CHATGPT_GUIDE);

    expect(blocks.filter((b) => b.type === 'badge')).toEqual([
      { type: 'badge', text: 'نبدأ من الصفر', tone: 'success' },
      { type: 'badge', text: 'أهمية كاملة في الامتحان', tone: 'info' },
      { type: 'badge', text: 'من أهم أجزاء Module 1', tone: 'danger' },
      { type: 'badge', text: 'احتمال كبير في Choose وWritten وComplete', tone: 'danger' },
    ]);

    expect(blocks.find((b) => b.type === 'citations')).toEqual({
      type: 'citations',
      files: ['Chapter 1(1).md', 'MCQ _Review 1_ Solved (1).pdf'],
    });

    expect(blocks.find((b) => b.type === 'math')).toEqual({
      type: 'math',
      latex: '\\sum\\_{i=1}^{n} i = \\frac{n(n+1)}{2}',
    });

    expect(blocks.find((b) => b.type === 'metrics')).toEqual({
      type: 'metrics',
      items: [
        { label: 'CPU Usage', value: '32%' },
        { label: 'RAM Usage', value: '64%' },
        { label: 'Storage', value: '48%' },
      ],
    });

    const timeline = blocks.find((b) => b.type === 'list' && b.timeline);
    expect(timeline?.type).toBe('list');
    if (timeline?.type === 'list') {
      expect(timeline.items).toHaveLength(2);
      expect(timeline.items[0]?.description).toEqual(['تحديد المشكلة والمتطلبات.']);
    }

    const practice = blocks.find((b) => b.type === 'practice');
    expect(practice?.type).toBe('practice');
    if (practice?.type === 'practice') {
      expect(practice.questions).toHaveLength(2);
      expect(practice.questions[0]?.options.map((o) => o.label)).toEqual(['A', 'B', 'C', 'D']);
    }
  });

  it('parses Claude & Gemini GFM features: backtick pipes, alignments, nested lists, tasks, callouts, diff, mermaid, details, Q&A, footnotes', () => {
    const blocks = parseStudyGuide(SAMPLE_CLAUDE_AND_GEMINI);

    // Table preserves `A | B` inside a single cell + captures column alignments
    const table = blocks.find((b) => b.type === 'table');
    expect(table?.type).toBe('table');
    if (table?.type === 'table') {
      expect(table.alignments).toEqual(['left', 'center', 'right', 'center']);
      expect(table.rows[0]).toEqual(['**دعم Pipes**', '`A | B`', '`C && D`', '✅']);
    }

    // Nested bullet list preserves 3 levels
    const nestedList = blocks.find((b) => b.type === 'list' && !b.taskList && !b.ordered);
    expect(nestedList?.type).toBe('list');
    if (nestedList?.type === 'list') {
      expect(nestedList.items[0]?.children?.[0]?.items[0]?.children?.[0]?.items[0]?.text).toBe(
        'فرعية أعمق'
      );
    }

    // Task checklist
    const taskList = blocks.find((b) => b.type === 'list' && b.taskList);
    expect(taskList?.type).toBe('list');
    if (taskList?.type === 'list') {
      expect(taskList.items.map((x) => x.checked)).toEqual([true, false]);
    }

    // Emoji warning callout & GitHub [!NOTE] callout
    const callouts = blocks.filter((b) => b.type === 'callout');
    expect(callouts.some((c) => c.type === 'callout' && c.tone === 'warning')).toBe(true);
    expect(callouts.some((c) => c.type === 'callout' && c.titleKey === 'calloutNote')).toBe(true);

    // Details disclosure
    const details = blocks.find((b) => b.type === 'details');
    expect(details?.type).toBe('details');

    // Gemini Q&A with options + answerNote
    const qa = blocks.find((b) => b.type === 'qa');
    expect(qa?.type).toBe('qa');
    if (qa?.type === 'qa') {
      expect(qa.options?.map((o) => o.label)).toEqual(['A', 'B', 'C', 'D']);
      expect(qa.answerNote).toContain('TCP');
    }

    // Footnotes collected at end
    expect(blocks[blocks.length - 1]).toEqual({
      type: 'footnotes',
      items: [{ id: '1', text: 'نص الحاشية السفلية.' }],
    });
  });

  it('parses LaTeX formulas & Mermaid flowcharts cleanly in zero-dep engines', () => {
    const mathAst = parseLatexMath('\\sum\\_{i=1}^{n} i = \\frac{n(n+1)}{2}');
    expect(mathAst.some((n) => n.kind === 'bigop' && n.symbol === '\u2211')).toBe(true);
    expect(mathAst.some((n) => n.kind === 'frac')).toBe(true);

    const chart = parseMermaidFlowchart(
      'flowchart LR\n  A[Start] --> B{Valid?}\n  B -->|Yes| C[Save]\n  B -->|No| D[Error]'
    );
    expect(chart?.direction).toBe('LR');
    expect(chart?.nodes).toHaveLength(4);
    expect(chart?.nodes.find((n) => n.id === 'B')?.shape).toBe('diamond');
    expect(chart?.edges.filter((e) => e.label)).toHaveLength(2);
  });

  it('renders unified StudyDrill primitives cleanly across all 3 platforms (currency safety, mermaid toggle, details, Q&A reveal, link cleanup)', () => {
    const { container } = render(
      <StudyGuideRenderer content={`${SAMPLE_CHATGPT_GUIDE}\n\n${SAMPLE_CLAUDE_AND_GEMINI}`} />
    );

    // Currency $50 .. $150 stays plain text (never mangled into math)
    expect(container.textContent).toContain('$50');
    expect(container.textContent).toContain('$150');

    // No raw markdown syntax leaks
    expect(container.textContent).not.toContain('**On-demand');
    expect(container.textContent).not.toContain('~~مشطوب~~');
    expect(container.textContent).not.toContain('صحح إجاباتي');

    // <kbd>, <sub>, <sup>, <del> rendered as semantic HTML
    expect(container.querySelector('kbd')?.textContent).toBe('Ctrl');
    expect(container.querySelector('sub')?.textContent).toBe('2');
    expect(container.querySelector('del')?.textContent).toBe('مشطوب');

    // Pure-English NIST blockquote aligns LTR
    const quote = container.querySelector('blockquote');
    expect(quote?.getAttribute('dir')).toBe('ltr');

    // Tracking params & Google redirect wrappers cleaned on links
    const links = Array.from(container.querySelectorAll('a[href^="https://"]'));
    expect(links.some((a) => a.getAttribute('href') === 'https://github.com/')).toBe(true);
    expect(links.some((a) => a.getAttribute('href') === 'https://example.com/test')).toBe(true);

    // Collapsible <details> opens on click
    expect(screen.queryByText('محتوى مخفي داخل التفاصيل')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /اضغط للتفاصيل/ }));
    expect(screen.getByText('محتوى مخفي داخل التفاصيل')).toBeInTheDocument();

    // Gemini Q&A answer reveal toggle works
    expect(screen.queryByText(/المصافحة الثلاثية/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /إظهار الإجابة|Show Answer/ }));
    expect(screen.getByText(/المصافحة الثلاثية/)).toBeInTheDocument();

    // Interactive practice quiz tracks selection
    expect(screen.getByText('0/2')).toBeInTheDocument();
    const optBtn = screen.getByRole('button', { name: /On-demand self-service/i });
    fireEvent.click(optBtn);
    expect(screen.getByText('1/2')).toBeInTheDocument();
  });
});
