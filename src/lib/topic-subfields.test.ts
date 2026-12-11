// @vitest-environment node

import { FeedTag, isTopicName, Topic } from "@/api/paper-schema"
import { topicSubfieldFetchers } from "@/lib/openalex"
import subfields from "@/lib/openalex-subfields.json"
import { topicsOf } from "@/lib/openalex-taxonomy"
import {
  defaultSubfieldTarget,
  findTopicSubfield,
  subfieldsForTopic,
  topicSubfields,
} from "@/lib/topic-subfields"
import * as Schema from "effect/Schema"
import { describe, expect, it } from "vitest"

const isValidFeedTag = Schema.is(FeedTag)
const subfieldById = new Map(subfields.map((entry) => [entry.id, entry]))

describe("topic sub-fields", () => {
  it("covers every one of the 27 broad topics with at least three major sub-fields", () => {
    for (const topic of Topic.literals) {
      const entries = subfieldsForTopic(topic)
      expect(entries.length, topic).toBeGreaterThanOrEqual(3)
    }
  })

  it("keeps every sub-field id and tag unique and strictly separate from broad topic names", () => {
    const ids = new Set<string>()
    const tags = new Set<string>()

    for (const entry of topicSubfields) {
      expect(entry.id).toMatch(/^[a-z0-9-]+$/)
      expect(ids.has(entry.id), entry.id).toBe(false)
      ids.add(entry.id)

      const tagKey = entry.tag.toLowerCase()
      expect(tags.has(tagKey), entry.tag).toBe(false)
      tags.add(tagKey)

      expect(isTopicName(entry.tag), entry.tag).toBe(false)
      expect(isValidFeedTag(entry.tag), entry.tag).toBe(true)
      expect(findTopicSubfield(entry.id)).toEqual(entry)
    }
  })

  it("uses valid OpenAlex filters aligned with each sub-field's broad topic", () => {
    for (const entry of topicSubfields) {
      if (entry.filter.startsWith("primary_topic.subfield.id:")) {
        const rawIds = entry
          .filter
          .slice("primary_topic.subfield.id:".length)
          .split("|")
        expect(rawIds.length, entry.id).toBeGreaterThan(0)
        for (const raw of rawIds) {
          expect(raw, entry.id).toMatch(/^\d+$/)
          const id = Number(raw)
          const known = subfieldById.get(id)
          expect(known, `${entry.id}:${id}`).toBeDefined()
          const mapped = topicsOf(
            {
              subfield: { id: `https://openalex.org/subfields/${id}` },
              field: {
                id: `https://openalex.org/fields/${Math.floor(id / 100)}`,
              },
            },
            [],
          )
          expect(mapped[0], `${entry.id}:${id}`).toBe(entry.topic)
        }
      } else {
        expect(entry.filter, entry.id).toMatch(
          /^primary_topic\.id:T\d+(?:\|T\d+)*$/,
        )
      }
    }
  })

  it("exposes a dedicated fetcher for every sub-field with balanced targets across each topic", () => {
    expect(Object.keys(topicSubfieldFetchers)).toHaveLength(
      topicSubfields.length,
    )
    for (const entry of topicSubfields) {
      expect(typeof topicSubfieldFetchers[entry.id]).toBe("function")
      expect(entry.target, entry.id).toBe(defaultSubfieldTarget)
    }
    const csTargets = subfieldsForTopic("Computer Science").map((entry) =>
      entry.target
    )
    expect(new Set(csTargets)).toEqual(new Set([defaultSubfieldTarget]))
  })
})
