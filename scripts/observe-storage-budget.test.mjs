import assert from 'node:assert/strict';
import { test } from 'node:test';

import { observeStorageBudget } from './observe-storage-budget.mjs';

const emptyBucket = {
  storedBytes: 0,
  storageRateNanoEurosPerGbHourTtc: 1_000_000,
  forecastBillableEgressBytes: 0,
  egressRateNanoEurosPerGbTtc: 15_000_000,
};

function snapshot() {
  return {
    asOf: '2028-12-31T23:00:00.000Z',
    accruedCentsTtc: 147,
    buckets: { backups: { ...emptyBucket }, invoiceCopy: { ...emptyBucket } },
    uploads: [],
  };
}

test('combines both buckets, rounds started units and marks the threshold without dropping later uploads', () => {
  const input = snapshot();
  input.buckets.backups.storedBytes = 1;
  input.buckets.invoiceCopy.forecastBillableEgressBytes = 1;
  input.uploads = [
    { bucketRole: 'backups', bytes: 42, event: 'storage_budget_upload' },
    { bucketRole: 'invoiceCopy', bytes: 12_000_000_001, event: 'storage_budget_upload' },
    { bucketRole: 'backups', bytes: 10_000_000_000 },
  ];
  const result = observeStorageBudget(input);
  assert.equal(result.mode, 'observation');
  assert.equal(result.monthEndsAt, '2029-01-01T00:00:00.000Z');
  assert.equal(result.thresholdCentsTtc, 150);
  assert.deepEqual(result.baseline, { projectedCentsTtc: 149, atOrAboveThreshold: false });
  assert.deepEqual(result.scenarios, [
    { bucketRole: 'backups', bytes: 42, projectedCentsTtc: 149, atOrAboveThreshold: false },
    { bucketRole: 'invoiceCopy', bytes: 12_000_000_001, projectedCentsTtc: 150, atOrAboveThreshold: true },
    { bucketRole: 'backups', bytes: 10_000_000_000, projectedCentsTtc: 151, atOrAboveThreshold: true },
  ]);
  assert.equal(input.buckets.backups.storedBytes, 1);
});

test('counts a fractional final hour and includes the leap day in February', () => {
  const input = snapshot();
  input.asOf = '2028-02-28T23:59:59.999Z';
  input.accruedCentsTtc = 0;
  input.buckets.backups.storedBytes = 1;
  input.buckets.backups.storageRateNanoEurosPerGbHourTtc = 10_000_000;
  const result = observeStorageBudget(input);
  assert.equal(result.monthEndsAt, '2028-03-01T00:00:00.000Z');
  assert.equal(result.baseline.projectedCentsTtc, 25);
});

test('marks an existing projected overage without a candidate upload', () => {
  const input = snapshot();
  input.accruedCentsTtc = 150;
  assert.deepEqual(observeStorageBudget(input).baseline, {
    projectedCentsTtc: 150,
    atOrAboveThreshold: true,
  });
});

test('rejects unknown buckets and missing or invalid values instead of substituting zero', () => {
  const input = snapshot();
  input.uploads = [{ bucketRole: 'other', bytes: 1 }];
  assert.throws(() => observeStorageBudget(input), /upload.bucketRole/u);
  input.uploads = [{ bucketRole: 'backups', bytes: -1 }];
  assert.throws(() => observeStorageBudget(input), /upload.bytes/u);
  input.buckets.backups.storedBytes = undefined;
  assert.throws(() => observeStorageBudget(input), /backups.storedBytes/u);
  input.buckets.other = { ...emptyBucket };
  assert.throws(() => observeStorageBudget(input), /exactly backups and invoiceCopy/u);
  input.asOf = '2028-02-30T00:00:00.000Z';
  assert.throws(() => observeStorageBudget(input), /asOf/u);
});
