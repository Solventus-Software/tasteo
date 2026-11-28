import { defineSchema } from "convex/server";
import { schemaTablesPart1 } from "./lib/schemaTablesPart1";
import { schemaTablesPart2 } from "./lib/schemaTablesPart2";
import { schemaTablesPart2b } from "./lib/schemaTablesPart2b";
import { schemaTablesPart3 } from "./lib/schemaTablesPart3";
import { schemaTablesDomain } from "./lib/schemaTablesDomain";

/**
 * Convex schema composed from domain table blocks.
 */
export default defineSchema({
  ...schemaTablesPart1,
  ...schemaTablesPart2,
  ...schemaTablesPart2b,
  ...schemaTablesPart3,
  ...schemaTablesDomain,
});

export * from "./lib/schemaValidators";
