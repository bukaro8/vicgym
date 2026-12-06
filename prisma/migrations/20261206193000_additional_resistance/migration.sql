-- Additive only. Existing STACK_TOTAL/MACHINE_LEVEL snapshots remain unchanged.
ALTER TYPE "LoadEntryMode" ADD VALUE IF NOT EXISTS 'ADDITIONAL_WEIGHT';
