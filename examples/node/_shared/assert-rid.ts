import { strict as assert } from "node:assert";

const RID_PATTERN = /^[0-9a-f]{24}$/;

/** Проверяет RID, который типизированный фасад должен был создать до HTTP-запроса. */
export function assertGeneratedRid(value: unknown, path: string): asserts value is string {
  if (typeof value !== "string") {
    assert.fail(`${path}: SDK должен добавить строковый rid`);
  }
  assert.match(value, RID_PATTERN, `${path}: SDK должен добавить rid из 24 строчных hex-символов`);
}

/** Проверяет, что фасад буквально сохранил заранее созданную клиентом идентичность. */
export function assertPreservedRid(value: unknown, expected: string, path: string): void {
  assert.equal(value, expected, `${path}: SDK должен сохранить явный rid`);
}

/** Проверяет, что автоматическая подготовка запроса не изменила исходный draft. */
export function assertRidWasNotAdded(value: unknown, path: string): void {
  assert.equal(value, undefined, `${path}: SDK не должен добавлять rid во входной draft`);
}
