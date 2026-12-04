/**
 * Activity library — loader and prompt formatters.
 *
 * `activityLibrary.json` is the single tunable source of truth for the six activity
 * templates, transcribed from the Activity Library docs. Each template has a
 * `selection` block (what the selector prompt needs to choose a template) and an
 * `infill` block (what the later infill stage needs to fill the chosen template).
 * The two formatters below keep those concerns apart so neither prompt carries the
 * other's text.
 */

import library from './activityLibrary.json' assert { type: 'json' };

export function loadLibrary() {
  return library;
}

export function templateById(id) {
  return library.templates.find((t) => t.id === id) ?? null;
}

const bullets = (items, indent = '  ') => (items ?? []).map((x) => `${indent}- ${x}`).join('\n');

/**
 * Format the selection principles and every template's selection block for the prompt.
 * `rightOnAvailable` is true only when the caller supplied a RightOn! game catalog;
 * otherwise templates with `requiresCatalog` are listed as unavailable so the model
 * never selects them on fit alone.
 *
 * Deliberately left out of the prompt, to keep the block small: `description` (restates
 * `selectWhen`) and `selection.guidance` (restates `bestFit`). Both stay in the JSON
 * for tuning and for the infill formatter. This output is static across sessions, so
 * the caller should place it FIRST in the prompt, ahead of any session data, to get
 * exact-prefix prompt caching on it.
 */
export function formatForSelection(lib = library, { rightOnAvailable = false } = {}) {
  const p = lib.selectionPrinciples;
  const out = [];

  out.push('## Selection principles');
  out.push(p.purpose);
  out.push('');
  out.push(p.primaryMoveOverArtifact);
  out.push('');
  if (p.compareVsMakeYourCase) { out.push(p.compareVsMakeYourCase); out.push(''); }
  out.push(`Judge fit across: ${p.fitDimensions.join('; ')}.`);
  out.push('');
  out.push(`Top ${p.topTwo.count}: ${p.topTwo.preferDistinct} ${p.topTwo.sameTemplateAllowedWhen} ${p.topTwo.neverForVariety}`);
  if (p.terminology?.length) {
    out.push('');
    out.push('Terminology you may encounter:');
    out.push(bullets(p.terminology.map((t) => `"${t.term}" → ${t.meansTemplate}: ${t.note}`)));
  }

  out.push('', '## Templates');
  for (const t of lib.templates) {
    const unavailable = t.requiresCatalog && !rightOnAvailable;
    out.push('');
    out.push(`### ${t.id} — ${t.title}${unavailable ? '  [UNAVAILABLE: no game catalog supplied — do not select]' : ''}`);
    out.push(`Primary move: ${t.primaryMove} (${t.primaryMoveLong})`);
    const s = t.selection;
    out.push(`Select when the need is to: ${s.selectWhen}`);
    out.push(`Best fit: ${s.bestFit}`);
    if (s.prioritizeWhen?.length) { out.push('Prioritize when:'); out.push(bullets(s.prioritizeWhen)); }
    if (s.lessAppropriateWhen?.length) { out.push('Less appropriate when:'); out.push(bullets(s.lessAppropriateWhen)); }
    if (s.steering?.length) {
      out.push(`Prefer instead: ${s.steering.map((x) => `${x.prefer} when ${x.when.replace(/\.$/, '')}`).join('; ')}.`);
    }
    if (s.doNot?.length) { out.push('Do not:'); out.push(bullets(s.doNot)); }
  }
  return out.join('\n');
}

/** Format one template's infill block for the activity-generation prompt. */
export function formatForInfill(t) {
  if (!t) return '';
  const f = t.infill;
  const out = [];
  out.push(`## Template: ${t.title} — ${t.primaryMove} (${t.primaryMoveLong})`);
  out.push(t.description);
  if (f.runSteps?.length) {
    out.push('', 'How to run it: these steps, in this order. Each title and grouping is fixed by the template.');
    out.push(bullets(f.runSteps.map((s, i) => {
      const grouping = s.groupings.length ? s.groupings.join(' or ') : 'no regrouping';
      return `${i + 1}. ${s.title} [${grouping}]${s.optional ? ' (optional, filled in for you)' : ''}: ${s.guidance}`;
    })));
    if (f.groupingPattern) out.push('', `Required grouping pattern: ${f.groupingPattern}`);
  } else {
    out.push('', 'Classroom flow:');
    out.push(bullets((f.classroomFlow ?? []).map((s, i) => `${i + 1}. ${s.step}: ${s.description}`)));
    if (f.groupingPattern) out.push('', `Priority grouping pattern: ${f.groupingPattern}`);
  }
  if (f.examples?.length) {
    out.push('', 'Illustrative examples:');
    // `inPrompt: false` keeps a doc example in the library but out of the prompt.
    for (const ex of f.examples.filter((e) => e.inPrompt !== false)) {
      out.push(`  - ${ex.topic}${ex.claim ? ` — claim: "${ex.claim}"` : ''}: ${ex.summary}`);
      if (ex.problem) out.push(`      Problem: ${ex.problem}`);
      for (const st of ex.strategies ?? []) out.push(`      ${st.label}: ${st.steps.join(' → ')}`);
      if (ex.facilitation?.length) out.push('      Teacher facilitation:');
      for (const q of ex.facilitation ?? []) {
        out.push(`      Ask: ${q.ask}`);
        out.push(`      Notes: ${q.notes ?? q.expected}`);
        out.push(`      Why: ${q.why}`);
      }
      if (ex.closingQuestions?.length) out.push('      Closing discussion questions:');
      for (const q of ex.closingQuestions ?? []) {
        out.push(`      Ask: ${q.ask}`);
        out.push(`      Notes: ${q.notes}`);
      }
      if (ex.takeaway) out.push(`      Mathematical takeaway: ${ex.takeaway}`);
    }
  }
  if (f.facilitation) {
    out.push('', 'Teacher facilitation:');
    out.push(`  ${f.facilitation.guidance}`);
    out.push('  Useful prompts:');
    out.push(bullets(f.facilitation.prompts, '    '));
  }
  if (f.assessmentContext) {
    out.push('', 'Assessment context:');
    out.push(`  - Multiple choice: ${f.assessmentContext.multipleChoice}`);
    out.push(`  - Open response: ${f.assessmentContext.openResponse}`);
  }
  if (f.designNotes?.length) { out.push('', 'Design and implementation notes:'); out.push(bullets(f.designNotes)); }
  if (f.views) {
    out.push('', 'Views:');
    out.push(`  - Student view: ${f.views.student}`);
    out.push(`  - Teacher view: ${f.views.teacher}`);
  }
  if (f.optionalExtension) out.push('', `Optional extension: ${f.optionalExtension}`);
  return out.join('\n');
}

/**
 * Format sections of `designGuidance`, the Wave 2 doc's general guidance that
 * applies across templates. Each prompt asks for only the sections it needs, so
 * the activity prompt doesn't carry the closing-discussion rules and vice versa.
 *
 * Sections: purpose, principles, timing, grouping, views, workedExamples,
 * stepGranularity, informationHierarchy, evidenceAndInference, closingDiscussion,
 * mathematicalTakeaway, discussionQuestions, watchFor, accuracyCheck.
 *
 * `templateId` is needed by `principles` (only the principles the doc's matrix
 * marks PRIMARY for that template go into the prompt, Drew 2026-12-04) and by
 * `stepGranularity` (the step rule for that template), and narrows
 * `workedExamples` to that template's differentiation line.
 */
export function formatDesignGuidance(sections, { templateId = null, lib = library } = {}) {
  const g = lib.designGuidance ?? {};
  const out = [];
  const add = (heading, body) => { out.push('', `### ${heading}`, body); };
  for (const section of sections) {
    switch (section) {
      case 'purpose':
        add('Design purpose', bullets(g.purpose)); break;
      case 'principles': {
        const p = g.principles;
        const row = p?.matrix?.[templateId];
        if (!row) throw new Error(`No principles matrix row for template "${templateId}"`);
        const primary = p.items.filter((it) => row[String(it.id)] === 'PRIMARY');
        add('Research-informed instructional principles', [
          p.intro,
          // Title and summary only (2026-12-04, token cut); each principle's
          // guidance bullets stay in the library.
          ...primary.map((it) => `${it.id}. ${it.title}: ${it.summary}`),
          bullets(p.application, ''),
        ].join('\n'));
        break;
      }
      case 'timing':
        add('Timing', g.timing); break;
      case 'grouping':
        add('Grouping', `${g.grouping.principle}\n${bullets(g.grouping.patterns)}`); break;
      case 'views':
        add('Teacher and Student views', `${g.views.principle}\n  - Student view: ${g.views.student}\n  - Teacher view: ${g.views.teacher}`); break;
      case 'workedExamples': {
        const w = g.workedExamples;
        const own = templateId ? w.byTemplate?.[templateId] : null;
        add('Worked examples: quantity, differentiation, and teacher choice', [
          w.rule,
          bullets(w.generation),
          // The seven differentiation dimensions stay in the library; the
          // template's own preference below says the same for this template.
          ...(own ? [own] : []),
          w.quality,
        ].join('\n'));
        break;
      }
      case 'stepGranularity': {
        // Only this template's step rule goes into the prompt; `counts` stays in the
        // JSON as the doc's record, its numbers carried by application.withMinimum.
        const sg = g.stepGranularity;
        if (!templateId) throw new Error('stepGranularity needs a templateId');
        const hasMinimum = sg.minimumAppliesTo.includes(templateId);
        const application = hasMinimum ? sg.application.withMinimum : sg.application.withoutMinimum;
        add('Worked solutions: step granularity and reasoning visibility', [sg.rule, application, bullets(sg.generation)].join('\n'));
        break;
      }
      case 'informationHierarchy':
        add('Why This Activity', g.informationHierarchy.whyThisActivity); break;
      case 'evidenceAndInference':
        add('Evidence and inference from multiple-choice responses', bullets(g.evidenceAndInference)); break;
      case 'closingDiscussion': {
        const c = g.closingDiscussion;
        add('Closing Discussion', [c.purpose, c.components, c.instructionalNeed, bullets(c.relationship), c.facilitationRelationship, c.multipleExamples, c.order].filter(Boolean).join('\n'));
        break;
      }
      case 'mathematicalTakeaway':
        add('Mathematical Takeaway', `${g.mathematicalTakeaway.definition}\n${bullets(g.mathematicalTakeaway.requirements)}`); break;
      case 'discussionQuestions': {
        const d = g.discussionQuestions;
        const types = Object.entries(d.types).map(([k, v]) => `${k}: ${v}`);
        add(`Discussion Questions (exactly ${d.count})`, [d.purpose, 'Purposes:', bullets(types), d.typesNote, 'Each question must:', bullets(d.requirements)].join('\n'));
        break;
      }
      case 'watchFor': {
        const w = g.watchFor;
        const parts = Object.entries(w.structure).map(([k, v]) => `${k}: ${v}`);
        add('Watch For, Try Asking, How to Respond', [w.purpose, w.count, 'Each set:', bullets(parts), 'Rules:', bullets(w.rules), `Flow: ${w.flow}`].join('\n'));
        break;
      }
      case 'accuracyCheck':
        add('Mathematical accuracy and coherence check', bullets(g.accuracyCheck)); break;
      default:
        throw new Error(`Unknown designGuidance section "${section}"`);
    }
  }
  return out.join('\n').trim();
}
