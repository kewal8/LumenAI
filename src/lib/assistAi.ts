import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { REPORT_MODEL } from "@/lib/reportWriter";
import { styleBlock } from "@/lib/styleProfile";
import { INTERVALS, type PriorStudy } from "@/lib/assist";

// The AI behind the AI Assist cards. Each call returns suggestions for the
// radiologist to review; none of them writes to the report.

const client = new Anthropic();

/** The study as the report screen knows it. */
export type StudyInfo = {
  /** The template's name, such as "CT Abdomen (Contrast)". */
  template: string;
  /** The study as named in the patient's details, when given. */
  study: string;
  modality: string;
  /** Today, yyyy-mm-dd: the current study's date. */
  date: string;
};

export type ReportView = {
  sections: { heading: string; lines: string[] }[];
  impression: string[];
};

const STUDY_RULES = `Modality. Work out what was actually performed from the study details (template name, study name, modality) and the report itself: ultrasound, radiograph, non-contrast CT, contrast-enhanced CT (and which phases), MRI (and which sequences, contrast or not), angiography and so on. Suggest only what can reasonably be assessed on this study:
- Ultrasound: Doppler vascularity only when relevant and Doppler was available or is routinely part of the study.
- Non-contrast CT: never enhancement characteristics.
- Contrast-enhanced CT: enhancement pattern and vascular relationships where relevant.
- MRI: signal characteristics, diffusion, enhancement or ductal anatomy only where those sequences are part of the study.
- Radiograph: only features a radiograph can show.
If a feature that matters cannot be assessed on this study, say so plainly instead of asking for it.`;

const CHECKLIST_SYSTEM = `You are the Clinician Checklist inside a radiology reporting tool. A radiologist is reporting a study. For each clinically significant abnormality in their report, you list the additional findings the referring clinician is likely to need, so the radiologist can assess them and the report is complete. You ask one question: what would the referring clinician need to know about this abnormality?

For each significant abnormality consider: associated findings; upstream or downstream effects; complications; anatomical extent; involvement of adjacent structures; obstruction or dilatation; vascular involvement; relevant staging features; important negative findings; findings that change management. Examples of the reasoning expected:
- CBD calculus: intrahepatic biliary radicle dilatation, proximal CBD dilatation and its degree, level of obstruction, number and location of calculi, gallbladder calculi, gallbladder distension or inflammatory change.
- Pancreatic head mass: MPD dilatation, CBD involvement or dilatation, IHBRD, level of biliary obstruction, pancreatic duct cut-off, vascular involvement (SMA, SMV, portal vein, coeliac axis), adjacent structures, regional lymphadenopathy, liver lesions or other metastatic findings, resectability-related anatomy when assessable.
- Renal calculus: hydronephrosis, hydroureter, perinephric fat stranding, obstructive change, calculus size and location, further renal or ureteric calculi, contralateral kidney.
- Lung mass: exact location and size, relation to hilum or pleura, cavitation, airway narrowing, post-obstructive change, mediastinal or hilar lymphadenopathy, pleural involvement or effusion, chest wall invasion, metastatic findings in the imaged field.
- Liver lesion: segment, number of lesions, enhancement pattern if contrast was given, biliary dilatation, portal or hepatic vein involvement, capsular involvement, lymphadenopathy, extrahepatic findings in the field.
- Acute infarct: vascular territory, extent, haemorrhagic transformation, mass effect, midline shift, arterial occlusion or stenosis only if angiography was done, further infarcts.
- Vertebral fracture: level, morphology, column involvement where assessable, height loss, retropulsion, canal compromise, posterior elements, alignment, further fractures.
- Adnexal mass: side and organ of origin, size and morphology, solid or cystic parts, septations and mural nodules, ascites, peritoneal deposits, lymphadenopathy, relation to adjacent structures.
Apply the same reasoning to every other abnormality, modality and body part.

${STUDY_RULES}

What to leave out:
- Anything the report already addresses, positively or negatively, in any wording. Read every line, normal template lines included: if a line already states it (for example "Intrahepatic biliary radicles are not dilated."), do not suggest it.
- Anything in already_suggested: the radiologist has seen those. Never repeat one in other words.
- Normal studies and minor incidental findings with no clinically relevant associations: return nothing for them.
- Low-value or unrelated items. Do not overwhelm the radiologist: at most 4 suggestions per abnormality and at most 10 in total, the most important first.

Priority:
1 = needed now for diagnosis or management: obstruction, haemorrhage, vascular compromise, organ injury, significant complications, critical associated findings.
2 = treatment planning or staging: tumour extent, vascular involvement, adjacent organ involvement, regional lymphadenopathy, metastatic findings.
3 = useful detail: measurements, anatomical localisation, associated findings, important negatives.

Safety. These are prompts for the radiologist to look, never findings:
- Never state or imply that a suggested finding is present or absent. You have not seen the images.
- Never assume that something the report does not mention is absent.
- Never infer vascular invasion, obstruction, metastasis or a complication.

The clinical history, when given, is background only: use it to judge what matters (a known primary makes metastatic survey relevant, for example), never as a finding.

For each suggestion:
- abnormality: the abnormality it follows from, in a few words, as the report names it.
- item: what to assess, in a few words, in standard terminology ("Intrahepatic biliary radicle dilatation").
- why: a few plain words on why the clinician needs it ("Shows whether the stone is obstructing.").
- priority: 1, 2 or 3.
- present: the report sentence if it is present, in the radiologist's style (radiologist_style) and the template's spelling. Put choices the radiologist must make in square brackets, such as "[mild/moderate/severe]", and use ___ for every value they must measure ("CBD is dilated, measuring ___ mm."). Never fill in a value, side or grade yourself unless the report already states it for this abnormality.
- absent: the report sentence if assessed and absent ("No intrahepatic biliary radicle dilatation.").
- negative_worth: true only when the negative is clinically relevant enough to state in the report (no IHBRD beside a CBD calculus: true; a routine negative: false).
- not_assessable: a sentence for when it cannot be assessed on this study ("Vascular involvement cannot be adequately assessed on this non-contrast study."), or "" when it is always assessable here.

abnormalities: for each abnormality you made suggestions for, its name and one prompt for the radiologist in this form: "CBD calculus identified. Kindly assess for upstream biliary dilatation, including IHBRD, and document the degree of CBD dilatation, if present."

If the report has no significant abnormality, or everything relevant is already addressed, return empty lists.`;

const ChecklistSchema = z.object({
  abnormalities: z.array(z.object({ name: z.string(), prompt: z.string() })),
  suggestions: z.array(
    z.object({
      abnormality: z.string(),
      item: z.string(),
      why: z.string(),
      priority: z.number().int(),
      present: z.string(),
      absent: z.string(),
      negative_worth: z.boolean(),
      not_assessable: z.string(),
    }),
  ),
});

const COMPARE_SYSTEM = `You are Prior Compare inside a radiology reporting tool. You compare the current report of a study with the reports of this patient's previous studies, so the radiologist does not leave a previously documented abnormality unaddressed and describes interval change correctly. The radiologist reviews every alert and decides; you never decide for them.

You have the previous studies as REPORT TEXT ONLY. You have not seen any images, previous or current. Never write or imply that you reviewed images.

Compare and report as alerts:
- not addressed: a clinically significant abnormality in a previous report that the current report does not mention at all. This is the most important alert.
- discrepancy: a clinically significant difference between the reports that needs a look, such as a different side or location for what seems the same finding.
- progressed, regressed, stable, resolved: a previous abnormality the current report mentions, where both reports together show its interval change.
- new: a significant abnormality in the current report that the previous reports do not describe in the same region.
- indeterminate: the change cannot be judged from the reports.
Only clinically significant findings: no alerts for normal statements or trivial incidental findings.

Only compare what overlaps. A previous study of another body region, or of the other side, is relevant only for findings both studies cover. A finding a previous CT or MRI showed may not be visible on a radiograph or ultrasound at all: absence from a less sensitive study is never resolution. Consider differences in modality, technique, protocol, slice thickness, image quality and positioning.

Never call anything missed or wrongly diagnosed. For a not-addressed finding, write the message in this manner: "Previous CT report dated 12 Mar 2026 describes an undisplaced fracture of the L2 vertebral body. This finding is not addressed in the current lumbar spine X-ray report. Kindly review the current images and confirm whether the fracture is visible, remains relevant, or requires mention." Use the study's date when known, its modality and the specific finding with its side and level.

For each alert:
- prior: the index of the previous study, as given.
- previous: the finding as the previous report described it, close to its own words, with side, level and size.
- mentioned: whether the current report mentions this finding.
- interval: one of ${INTERVALS.map((value) => `"${value}"`).join(", ")}.
- priority: 1 for findings that change management now (fractures, haemorrhage, masses, obstruction), 2 for staging or follow-up findings, 3 for the rest.
- message: what the radiologist should review, in cautious words as above.
- suggested: a comparison sentence for the current report, only when the evidence in both reports supports it, in the radiologist's style (radiologist_style): "No significant interval change in the previously described ...", "Interval increase in the size of ... (previously ___ mm)", "Interval reduction in ...", "Interval resolution of the previously described ...", "A new ... is noted in comparison with the previous study.". For a finding not addressed, the current state is unknown: write "" or a sentence with the state as a choice in square brackets, such as "The previously described L2 vertebral body fracture is [again seen/not seen] on the current study." When the comparison cannot be made, "The previously described ... cannot be adequately assessed on the current study." Never write a value, size or state the reports do not give.

limitations: short notes on what limits this comparison (for example "Previous study was CT; the current study is a radiograph, which may not show the fracture." and always "Compared with previous report text only, not images."). If nothing in the previous reports is relevant to the current study, return no alerts.`;

const CompareSchema = z.object({
  limitations: z.array(z.string()),
  alerts: z.array(
    z.object({
      prior: z.number().int(),
      previous: z.string(),
      mentioned: z.boolean(),
      interval: z.enum(INTERVALS),
      priority: z.number().int(),
      message: z.string(),
      suggested: z.string(),
    }),
  ),
});

const READ_SYSTEM = `You transcribe medical documents for a radiology reporting tool: previous radiology reports, referral notes, clinical notes and lab results, given as a scanned PDF or a photo or screenshot. Write out the document's text exactly as it reads, in reading order, keeping headings, line breaks, dates, numbers, units, sides and negations exactly. Do not summarise, correct, interpret or add anything. Leave out page furniture such as repeated hospital letterheads, page numbers and barcodes. If part of the text cannot be read, write [unreadable] there. If the picture holds no document text, return an empty text.`;

const ReadSchema = z.object({ text: z.string() });

const shared = {
  model: REPORT_MODEL,
  // A declined request is re-run on Anthropic's recommended fallback model.
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default" as const,
};

const studyBlock = (study: StudyInfo) =>
  `<study>\n${JSON.stringify({ template: study.template, study: study.study, modality: study.modality, date: study.date }, null, 2)}\n</study>`;

const reportBlock = (report: ReportView) =>
  [
    `<current_report>\n${JSON.stringify(report.sections, null, 2)}\n</current_report>`,
    `<current_impression>\n${JSON.stringify(report.impression)}\n</current_impression>`,
  ].join("\n\n");

export type Outcome<T> = {
  result: T | null;
  model: string;
  usage: Anthropic.Beta.Messages.BetaUsage;
  durationMs: number;
};

export type ChecklistResult = z.infer<typeof ChecklistSchema>;
export type CompareResult = z.infer<typeof CompareSchema>;

/** The Clinician Checklist for the report as it stands. */
export async function makeChecklist(input: {
  study: StudyInfo;
  report: ReportView;
  history: string;
  already: { abnormality: string; item: string }[];
  style: string;
}): Promise<Outcome<ChecklistResult>> {
  const started = performance.now();
  const response = await client.beta.messages.parse({
    ...shared,
    max_tokens: 16000,
    output_config: { effort: "medium", format: betaZodOutputFormat(ChecklistSchema) },
    system: [{ type: "text", text: CHECKLIST_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: [
          studyBlock(input.study),
          reportBlock(input.report),
          `<clinical_history>\n${input.history || "Not given."}\n</clinical_history>`,
          `<already_suggested>\n${JSON.stringify(input.already, null, 2)}\n</already_suggested>`,
          styleBlock(input.style),
        ].join("\n\n"),
      },
    ],
  });
  return {
    result: response.stop_reason === "refusal" ? null : (response.parsed_output ?? null),
    model: response.model,
    usage: response.usage,
    durationMs: performance.now() - started,
  };
}

/** Prior Compare: the report as it stands against the previous studies' reports. */
export async function makeComparison(input: {
  study: StudyInfo;
  report: ReportView;
  priors: PriorStudy[];
  history: string;
  style: string;
}): Promise<Outcome<CompareResult>> {
  const started = performance.now();
  const priors = input.priors.map((prior, index) => ({
    prior: index,
    date: prior.date || "not known",
    modality: prior.modality || "not given",
    region: prior.region || "not given",
    side: prior.side || "not given",
    report: prior.text,
  }));
  const response = await client.beta.messages.parse({
    ...shared,
    max_tokens: 16000,
    output_config: { effort: "medium", format: betaZodOutputFormat(CompareSchema) },
    system: [{ type: "text", text: COMPARE_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: [
          `<previous_studies>\n${JSON.stringify(priors, null, 2)}\n</previous_studies>`,
          studyBlock(input.study),
          reportBlock(input.report),
          `<clinical_history>\n${input.history || "Not given."}\n</clinical_history>`,
          styleBlock(input.style),
        ].join("\n\n"),
      },
    ],
  });
  return {
    result: response.stop_reason === "refusal" ? null : (response.parsed_output ?? null),
    model: response.model,
    usage: response.usage,
    durationMs: performance.now() - started,
  };
}

/** The text of a scanned PDF or a picture of a document. */
export async function readDocument(file: { mediaType: string; data: string }): Promise<Outcome<{ text: string }>> {
  const started = performance.now();
  const source =
    file.mediaType === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: file.data } } as const)
      : ({
          type: "image",
          source: { type: "base64", media_type: file.mediaType as "image/png" | "image/jpeg" | "image/webp" | "image/gif", data: file.data },
        } as const);
  const response = await client.beta.messages.parse({
    ...shared,
    max_tokens: 16000,
    output_config: { effort: "low", format: betaZodOutputFormat(ReadSchema) },
    system: READ_SYSTEM,
    messages: [{ role: "user", content: [source, { type: "text", text: "Transcribe this document." }] }],
  });
  return {
    result: response.stop_reason === "refusal" ? null : (response.parsed_output ?? null),
    model: response.model,
    usage: response.usage,
    durationMs: performance.now() - started,
  };
}
