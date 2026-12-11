import { isTopicName, Topic } from "@/api/paper-schema"
import {
  subfieldTag,
  topicFilter,
  topicsOf,
  topicSources,
  unfiledSubfields,
} from "@/lib/openalex-taxonomy"
import * as Schema from "effect/Schema"
import { describe, expect, it } from "vitest"
import snapshot from "./openalex-subfields.json"

// Every OpenAlex subfield, as `GET /subfields` listed them on 2026-12-11.
const subfields = Schema.decodeUnknownSync(
  Schema.Array(Schema.Struct({
    id: Schema.Number,
    name: Schema.String,
    field: Schema.Number,
    fieldName: Schema.String,
  })),
)(snapshot)

const classified = (subfield: number) => ({
  subfield: { id: `https://openalex.org/subfields/${subfield}` },
  field: { id: `https://openalex.org/fields/${Math.floor(subfield / 100)}` },
})

describe("OpenAlex taxonomy", () => {
  it("gives every topic a place to fetch from", () => {
    for (const topic of Topic.literals) {
      const { fields = [], subfields = [] } = topicSources[topic]
      expect(fields.length + subfields.length, topic).toBeGreaterThan(0)
      expect(topicFilter(topic), topic).toMatch(
        /^primary_topic\.(field|subfield)\.id:\d/,
      )
    }
  })

  it("claims each field and subfield for one topic only", () => {
    const owners = new Map<string, Topic>()
    for (const topic of Topic.literals) {
      const { fields = [], subfields = [] } = topicSources[topic]
      for (
        const place of [
          ...fields.map((id) => `field ${id}`),
          ...subfields.map((id) => `subfield ${id}`),
        ]
      ) {
        expect(owners.get(place), `${place} for ${topic}`).toBeUndefined()
        owners.set(place, topic)
      }
    }
  })

  it("names only fields and subfields OpenAlex has", () => {
    const known = new Set(subfields.map((subfield) => subfield.id))
    const fields = new Set(subfields.map((subfield) => subfield.field))
    expect(known.size).toBe(252)
    expect(fields.size).toBe(26)
    for (const topic of Topic.literals) {
      const source = topicSources[topic]
      for (const field of source.fields ?? []) {
        expect(fields.has(field), `${topic} field ${field}`).toBe(true)
      }
      for (const subfield of source.subfields ?? []) {
        expect(known.has(subfield), `${topic} subfield ${subfield}`).toBe(true)
      }
    }
    for (const subfield of unfiledSubfields) {
      expect(known.has(subfield), `unfiled ${subfield}`).toBe(true)
    }
  })

  it("files every subfield under a topic or leaves it unfiled on purpose", () => {
    for (const { id, name } of subfields) {
      const [topic] = topicsOf(classified(id), [])
      expect(
        topic === undefined,
        `${id} ${name}: filed under ${topic ?? "nothing"}`,
      )
        .toBe(unfiledSubfields.includes(id))
    }
  })

  it("asks a topic's stream for exactly the subfields filed under it", () => {
    // A subfield asked for but filed elsewhere would be dropped by the topic's
    // own feed; one filed here but not asked for would never be fetched for it.
    for (const topic of Topic.literals) {
      const filter = topicFilter(topic)
      const asked = (/^primary_topic\.subfield\.id:([\d|]+)$/
        .exec(filter)
        ?.[1] ?? "")
        .split("|")
        .map(Number)
      const filed = subfields
        .filter(({ id }) => topicsOf(classified(id), [])[0] === topic)
        .map(({ id }) => id)

      expect(asked, topic).toEqual(filed)
      // OpenAlex takes at most 100 values in one OR filter.
      expect(asked.length, topic).toBeLessThanOrEqual(100)
    }
  })

  it("lets a subfield's topic outrank its field's", () => {
    expect(topicsOf(classified(1702), [])).toEqual(["Computer Science"])
    expect(topicsOf(classified(1705), [])).toEqual(["Computer Science"])
    expect(topicsOf(classified(2207), [])).toEqual(["Computer Science"])
    expect(topicsOf(classified(2210), [])).toEqual(["Engineering"])
  })

  it("lists secondary subjects after the primary, each once", () => {
    expect(
      topicsOf(classified(2303), [
        classified(2303),
        classified(1105),
        classified(2306),
        classified(1210),
      ]),
    )
      .toEqual(["Ecology", "Climate"])
  })

  it("leaves a work unfiled when its primary subject has no topic", () => {
    expect(topicsOf(classified(1210), [classified(1202)])).toEqual([])
    expect(topicsOf(null, [classified(1202)])).toEqual([])
    expect(topicsOf({ subfield: { id: "not an id" } }, [])).toEqual([])
  })

  it("derives specific subfield tags that never overlap any broad topic", () => {
    expect(subfieldTag(classified(1702))).toBe("Artificial Intelligence")
    expect(subfieldTag(classified(2207))).toBe(
      "Control and Systems Engineering",
    )
    expect(subfieldTag(classified(2730))).toBe("Oncology")
    expect(subfieldTag(classified(2003))).toBe("Finance")
    expect(subfieldTag(classified(1402))).toBe("Accounting")

    // Exact topic names, generic catch-alls and compound topic restatements stay out.
    expect(subfieldTag(classified(3304))).toBeUndefined()
    expect(subfieldTag(classified(3306))).toBeUndefined()
    expect(subfieldTag(classified(3308))).toBeUndefined()
    expect(subfieldTag(classified(3302))).toBeUndefined()
    expect(subfieldTag(classified(2200))).toBeUndefined()
    expect(subfieldTag(classified(3312))).toBeUndefined()
    expect(subfieldTag(classified(2002))).toBeUndefined()
    expect(subfieldTag(null)).toBeUndefined()

    for (const { id, name } of subfields) {
      const derived = subfieldTag(classified(id))
      if (derived !== undefined) {
        expect(isTopicName(derived), `${id} ${name}`).toBe(false)
      }
    }
  })
})
