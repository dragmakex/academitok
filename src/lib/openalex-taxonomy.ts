import { Topic } from "@/api/paper-schema"
import snapshot from "./openalex-subfields.json"

type TopicSource = {
  /** OpenAlex field ids filed under the topic unless a subfield says otherwise. */
  readonly fields?: ReadonlyArray<number>
  /** OpenAlex subfield ids filed under the topic whatever their field. */
  readonly subfields?: ReadonlyArray<number>
}

/**
 * Where each research topic lives in the OpenAlex taxonomy (26 fields, 252
 * subfields). One table serves both directions: it says which works to ask for
 * when a reader opens a topic, and which topic a work belongs to when it
 * arrives through any other stream. A subfield entry outranks its field's, so
 * "Artificial Intelligence" (1702) is AI although its field (17) is Computer
 * Science. Subfields with no home here, listed in `unfiledSubfields`, carry
 * no topic and appear only in the unfiltered feed. `openalex-subfields.json`
 * is a snapshot of all 252 subfields (`GET /subfields`, 2026-12-11); its test
 * holds every one of them to a topic or to that list, and each topic's stream
 * asks for exactly the snapshot's subfields filed under it.
 *
 * A subfield's first two digits are its field.
 */
export const topicSources: Readonly<Record<Topic, TopicSource>> = {
  AI: { subfields: [1702, 1707] },
  Anthropology: { subfields: [3314, 3316] },
  Archaeology: { subfields: [3302, 1204] },
  Astronomy: { subfields: [3103, 1912] },
  Biology: { fields: [11, 13, 24, 34] },
  Business: { fields: [14] },
  Chemistry: { fields: [16, 15], subfields: [2304, 2505] },
  Climate: { subfields: [2306, 1902] },
  "Computer Science": { fields: [17], subfields: [3309, 1802, 2614] },
  Ecology: { subfields: [2303, 1105, 2302, 2309] },
  Economics: { fields: [20], subfields: [3303, 1803] },
  Education: { subfields: [3304] },
  Energy: { fields: [21] },
  Engineering: {
    fields: [22],
    subfields: [2305, 2311, 3313, 3311, 3307, 1502, 1507],
  },
  Environment: { subfields: [2310, 2312, 2308] },
  Geology: { fields: [19] },
  Health: { fields: [27, 29, 30, 35, 36], subfields: [3306, 2307, 1306] },
  History: { subfields: [1202, 1205] },
  Law: { subfields: [3308] },
  Linguistics: { subfields: [3310, 1203] },
  Mathematics: { fields: [26, 18] },
  Neuroscience: { fields: [28] },
  Philosophy: { subfields: [1211, 1207] },
  Physics: { fields: [31, 25], subfields: [2610] },
  "Political Science": { subfields: [3320, 3321] },
  Psychology: { fields: [32] },
  Religion: { subfields: [1212] },
  Robotics: { subfields: [2207] },
  Sociology: {
    subfields: [3312, 3300, 3305, 3315, 3317, 3318, 3319, 3322],
  },
}

/**
 * Subfields deliberately left without a topic, about 5% of OpenAlex's works:
 * the arts and the general humanities, which no topic here stands for.
 */
export const unfiledSubfields: ReadonlyArray<number> = [
  1200, // General Arts and Humanities
  1206, // Conservation
  1208, // Literature and Literary Theory
  1209, // Museology
  1210, // Music
  1213, // Visual Arts and Performing Arts
]

const topicBySubfield = new Map<number, Topic>()
const topicByField = new Map<number, Topic>()
for (const topic of Topic.literals) {
  for (const subfield of topicSources[topic].subfields ?? []) {
    topicBySubfield.set(subfield, topic)
  }
  for (const field of topicSources[topic].fields ?? []) {
    topicByField.set(field, topic)
  }
}

// What each topic's stream asks for: every subfield of the snapshot filed
// under it, wherever its field is. A subfield OpenAlex adds after the
// snapshot is filed by its field when it arrives, but not asked for.
const subfieldsByTopic = new Map<Topic, Array<number>>()
for (const { id } of snapshot) {
  const topic = topicBySubfield.get(id)
    ?? topicByField.get(Math.floor(id / 100))
  const listed = topic === undefined ? undefined : subfieldsByTopic.get(topic)
  if (listed !== undefined) {
    listed.push(id)
  } else if (topic !== undefined) {
    subfieldsByTopic.set(topic, [id])
  }
}

/**
 * Builds the OpenAlex filter that selects the works whose primary topic is
 * the given one: every subfield filed under it, as one OR list. OpenAlex
 * cannot OR a field with a subfield, so a topic that owns whole fields is
 * asked for as their subfields too, which also reaches the subfields it
 * claims from other fields. The largest list, Health's, is 68 of the 100
 * values one filter takes.
 * @param topic - Research topic.
 * @returns The `primary_topic.subfield.id` filter clause.
 */
export function topicFilter(topic: Topic): string {
  return `primary_topic.subfield.id:${
    (subfieldsByTopic.get(topic) ?? []).join("|")
  }`
}

/**
 * Reads the numeric id off an OpenAlex taxonomy URL.
 * @param id - `https://openalex.org/subfields/1702`, or nothing.
 * @returns `1702`, or nothing when the id is absent or malformed.
 */
function taxonomyId(id: string | null | undefined): number | undefined {
  const digits = id?.slice(id.lastIndexOf("/") + 1) ?? ""
  return /^\d+$/.test(digits) ? Number(digits) : undefined
}

type Classification = {
  readonly subfield?: { readonly id?: string | null } | null
  readonly field?: { readonly id?: string | null } | null
}

/**
 * Finds the research topic one OpenAlex classification belongs to.
 * @param classification - A subfield and its field.
 * @returns The topic, or nothing when no topic claims either.
 */
function homeOf(classification: Classification): Topic | undefined {
  const subfield = taxonomyId(classification.subfield?.id)
  const field = taxonomyId(classification.field?.id)
  return (subfield === undefined ? undefined : topicBySubfield.get(subfield))
    ?? (field === undefined ? undefined : topicByField.get(field))
}

/**
 * Files a work under research topics. The first topic is always the home of
 * the work's primary classification, because that is the topic whose stream
 * returns the work and the one a slide prints; a work whose primary
 * classification has no home is left unfiled rather than promoted to a
 * secondary subject.
 * @param primary - The work's `primary_topic`.
 * @param others - The rest of the work's `topics`.
 * @returns Distinct topics, primary first; empty when the primary has no home.
 */
export function topicsOf(
  primary: Classification | null | undefined,
  others: ReadonlyArray<Classification>,
): ReadonlyArray<Topic> {
  const home = primary ? homeOf(primary) : undefined
  if (home === undefined) {
    return []
  }
  const topics = new Set<Topic>([home])
  for (const classification of others) {
    const topic = homeOf(classification)
    if (topic !== undefined) {
      topics.add(topic)
    }
  }
  return [...topics]
}
