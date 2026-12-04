import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const BUCKET_ROLES = ['backups', 'invoiceCopy'];
const THRESHOLD_CENTS = 150;
const BYTES_PER_GB = 1_000_000_000n;
const NANO_EUROS_PER_CENT = 10_000_000n;
const MS_PER_HOUR = 3_600_000;

function record(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label}: expected an object`);
  }
  return value;
}

function integer(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label}: expected a non-negative safe integer`);
  }
  return BigInt(value);
}

function roundedUp(value, unit) {
  return (value + unit - 1n) / unit;
}

function bucketCost(bucket, hours) {
  // Budget conservatively: round each bucket's volume up and keep it through month-end.
  return (
    roundedUp(bucket.storedBytes, BYTES_PER_GB) * hours * bucket.storageRate +
    roundedUp(bucket.billableEgressBytes, BYTES_PER_GB) * bucket.egressRate
  );
}

export function observeStorageBudget(input) {
  const snapshot = record(input, 'snapshot');
  const start = new Date(typeof snapshot.asOf === 'string' ? snapshot.asOf : NaN);
  if (!Number.isFinite(start.getTime()) || start.toISOString() !== snapshot.asOf) {
    throw new Error('asOf: expected a UTC ISO timestamp with milliseconds');
  }
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1, 1);
  end.setUTCHours(0, 0, 0, 0);
  const startedHours = BigInt(Math.ceil((end.getTime() - start.getTime()) / MS_PER_HOUR));

  const buckets = record(snapshot.buckets, 'buckets');
  if (Object.keys(buckets).length !== BUCKET_ROLES.length) {
    throw new Error('buckets: expected exactly backups and invoiceCopy');
  }
  const inventories = new Map(
    BUCKET_ROLES.map((role) => {
      const bucket = record(buckets[role], role);
      const storageRate = integer(bucket.storageRateNanoEurosPerGbHourTtc, `${role}.storageRate`);
      if (storageRate === 0n)
        throw new Error(`${role}.storageRate: expected the positive rate before discounts`);
      return [
        role,
        {
          storedBytes: integer(bucket.storedBytes, `${role}.storedBytes`),
          billableEgressBytes: integer(
            bucket.forecastBillableEgressBytes,
            `${role}.forecastBillableEgressBytes`,
          ),
          storageRate,
          egressRate: integer(bucket.egressRateNanoEurosPerGbTtc, `${role}.egressRate`),
        },
      ];
    }),
  );
  const accrued = integer(snapshot.accruedCentsTtc, 'accruedCentsTtc') * NANO_EUROS_PER_CENT;
  const total = () => {
    let projected = accrued;
    for (const bucket of inventories.values()) projected += bucketCost(bucket, startedHours);
    const projectedCents = roundedUp(projected, NANO_EUROS_PER_CENT);
    if (projectedCents > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error('projected amount exceeds safe integer range');
    }
    return {
      projectedCentsTtc: Number(projectedCents),
      atOrAboveThreshold: projectedCents >= BigInt(THRESHOLD_CENTS),
    };
  };

  const baseline = total();
  if (snapshot.uploads !== undefined && !Array.isArray(snapshot.uploads)) {
    throw new Error('uploads: expected an array');
  }
  const scenarios = (snapshot.uploads ?? []).map((value) => {
    const upload = record(value, 'upload');
    const bucket = inventories.get(upload.bucketRole);
    if (bucket === undefined) throw new Error('upload.bucketRole: expected backups or invoiceCopy');
    bucket.storedBytes += integer(upload.bytes, 'upload.bytes');
    // Keep counting after the threshold: in observation mode the real sends all go ahead.
    return { bucketRole: upload.bucketRole, bytes: upload.bytes, ...total() };
  });

  return {
    mode: 'observation',
    asOf: snapshot.asOf,
    monthEndsAt: end.toISOString(),
    thresholdCentsTtc: THRESHOLD_CENTS,
    baseline,
    scenarios,
  };
}

if (process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [file] = process.argv.slice(2);
    if (process.argv.length !== 3)
      throw new Error('Usage: node scripts/observe-storage-budget.mjs <snapshot.json>');
    let input;
    try {
      input = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      throw new Error('Could not read the snapshot as JSON');
    }
    console.log(JSON.stringify(observeStorageBudget(input), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
