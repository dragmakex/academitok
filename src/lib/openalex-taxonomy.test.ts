import { Topic } from "@/api/paper-schema"
import {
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

  it("files a work under the topic whose stream returns it", () => {
    // Every work a topic's filter selects must come back filed under that
    // topic first, or the topic's own feed would drop what it fetched.
    for (const topic of Topic.literals) {
      const { fields = [], subfields: claimed = [] } = topicSources[topic]
      const excluded = [...topicFilter(topic).matchAll(/subfield\.id:!(\d+)/g)]
        .map(([, id]) => Number(id))
      const returned = fields.length > 0
        // A field's stream returns any of its subfields but the excluded ones.
        ? subfields
          .filter((subfield) =>
            fields.includes(subfield.field) && !excluded.includes(subfield.id)
          )
          .map((subfield) => subfield.id)
        : claimed

      for (const subfield of returned) {
        expect(topicsOf(classified(subfield), [])[0], `${topic} ${subfield}`)
          .toBe(topic)
      }
    }
  })

  it("lets a subfield's topic outrank its field's", () => {
    expect(topicsOf(classified(1702), [])).toEqual(["AI"])
    expect(topicsOf(classified(1705), [])).toEqual(["Computer Science"])
    expect(topicsOf(classified(2207), [])).toEqual(["Robotics"])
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
})
