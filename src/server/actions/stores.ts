"use server";
/** Vị trí công việc của từng cửa hàng. */
import { createStorePosition, newPositionSchema, setStorePosition, storePositionSchema } from "@/server/services/store-positions";
import { run } from "./run";

export const setStorePositionAction = async (input: unknown) => run(storePositionSchema, input, setStorePosition);
export const createStorePositionAction = async (input: unknown) => run(newPositionSchema, input, createStorePosition);
