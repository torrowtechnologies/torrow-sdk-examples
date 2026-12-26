import { isDeepStrictEqual } from "node:util";

/**
 * Одна проверка: «что ожидали от draft» vs «что пришло с сервера после GET».
 * Универсально для контакта, заметки, услуги и т.д.
 */
export type ExampleSavedRoundTripCheck<S, R> = {
  /** Имя проверки в тексте ошибки */
  label: string;
  expected: (draft: S) => unknown;
  actual: (fromServer: R) => unknown;
  /** По умолчанию — `util.isDeepStrictEqual` */
  equals?: (expected: unknown, actual: unknown) => boolean;
};

/**
 * Проверяет, что после `create`/`update` и последующего чтения сущности
 * выбранные поля совпадают с тем, что было отправлено (или с вычисленным из draft ожиданием).
 *
 * Указывай только поля, которые по контракту должны совпасть 1:1: сервер может
 * нормализовать структуры (`visitCard.fields`, даты и т.д.) — для них задай {@link ExampleSavedRoundTripCheck.equals}.
 */
export function assertExampleSavedMatchesServer<S, R>(
  draft: S,
  fromServer: R,
  checks: readonly ExampleSavedRoundTripCheck<S, R>[],
  context?: string,
): void {
  const prefix = context ? `${context}: ` : "";
  for (let i = 0; i < checks.length; i++) {
    const c = checks[i]!;
    const exp = c.expected(draft);
    const act = c.actual(fromServer);
    const ok = c.equals ? c.equals(exp, act) : isDeepStrictEqual(exp, act);
    if (!ok) {
      throw new Error(
        `${prefix}[${i + 1}/${checks.length}] "${c.label}": expected ${JSON.stringify(exp)} — actual ${JSON.stringify(act)}`,
      );
    }
  }
}

type SharedKeyOf<S, R> = keyof S & keyof R & string;

/**
 * Сахар: глубокое сравнение по списку общих ключей верхнего уровня.
 */
export function assertExampleSavedKeysDeepEqual<S extends object, R extends object>(
  draft: S,
  fromServer: R,
  keys: readonly SharedKeyOf<S, R>[],
  context?: string,
): void {
  const checks: ExampleSavedRoundTripCheck<S, R>[] = keys.map((key) => ({
    label: key,
    expected: (d) => (d as Record<string, unknown>)[key],
    actual: (r) => (r as Record<string, unknown>)[key],
  }));
  assertExampleSavedMatchesServer(draft, fromServer, checks, context);
}

export type AssertDraftSubtreeMatchesReadOptions = {
  /** Префикс сообщений об ошибке */
  context?: string;
  /**
   * Не сравнивать ветки, где в draft значение `undefined` (ключ считается «не задан»).
   * По умолчанию `true`.
   */
  skipUndefinedInDraft?: boolean;
};

function isPlainRecord(x: unknown): x is Record<string, unknown> {
  if (typeof x !== "object" || x === null || Array.isArray(x)) {
    return false;
  }
  const proto = Object.getPrototypeOf(x);

  return proto === null || proto === Object.prototype;
}

/**
 * Рекурсивно убирает ключи `meta` и `rid` из plain-object дерева (массивы обходятся).
 * Значения вроде `Date` и прочие не-plain объекты возвращаются как есть — без «копирования» через `Object.entries`.
 *
 * Типичный кейс примеров: вложенные строки `rid` в draft формы не обязаны совпасть с ответом API после `create`/`get`.
 */
export function omitMetaAndRidDeep(x: unknown): unknown {
  if (x === null || typeof x !== "object") {
    return x;
  }
  if (Array.isArray(x)) {
    return x.map(omitMetaAndRidDeep);
  }
  if (!isPlainRecord(x)) {
    return x;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) {
    if (k === "meta" || k === "rid") {
      continue;
    }
    out[k] = omitMetaAndRidDeep(v);
  }

  return out;
}

/** Краткое описание значения для сообщений об ошибках сравнения draft vs read. */
function valueShapeForError(v: unknown): string {
  if (v === null) {
    return "null";
  }
  if (v === undefined) {
    return "undefined";
  }
  if (Array.isArray(v)) {
    return `array(length=${v.length})`;
  }
  if (v instanceof Date) {
    return `Date(${v.toISOString()})`;
  }
  const t = typeof v;
  if (typeof v === "string") {
    const str = v;
    const s = str.length > 120 ? `${str.slice(0, 117)}…` : str;

    return `string(length=${str.length}, ${JSON.stringify(s)})`;
  }
  if (t === "number" || t === "boolean" || t === "bigint") {
    return `${t}(${String(v)})`;
  }
  if (t === "symbol") {
    return `symbol(${String(v)})`;
  }
  if (t !== "object") {
    return t;
  }
  const obj = v as object;
  const proto = Object.getPrototypeOf(obj);
  const ctor = proto?.constructor?.name ?? "Object";
  if (proto === null || proto === Object.prototype) {
    const keys = Object.keys(obj);
    const listed =
      keys.length <= 12 ? keys.join(", ") : `${keys.slice(0, 12).join(", ")}, …(+${keys.length - 12} more)`;

    return `plain object {${listed}}`;
  }

  return `${ctor} (not a plain record — subtree compare only recurses into plain objects and arrays)`;
}

function leafMismatchHint(draft: unknown, read: unknown): string {
  if (draft instanceof Date && typeof read === "string") {
    return "Often: draft has Date, read has ISO string from JSON — the field may not be declared as date-time in OpenAPI (HttpClient revives only declared date-time fields).";
  }
  if (typeof draft === "string" && read instanceof Date) {
    return "Often: draft has string, read has Date after parse — align types on both sides.";
  }
  if (isPlainRecord(draft) && (read instanceof Date || typeof read === "string")) {
    return "Often: draft is a plain object here but read is Date/string — check for wrong nesting or a field the server returns in another shape.";
  }
  if (draft instanceof Date && isPlainRecord(read)) {
    return "Often: draft is Date but read is a plain object — server may return a structured value for this path.";
  }

  return "";
}

function assertDraftSubtreeMatchesReadAt(
  draft: unknown,
  read: unknown,
  path: string,
  opts: { prefix: string; skipUndefinedInDraft: boolean },
): void {
  const { prefix, skipUndefinedInDraft } = opts;
  const at = path || "(root)";

  if (skipUndefinedInDraft && draft === undefined) {
    return;
  }

  if (Array.isArray(draft)) {
    if (!Array.isArray(read)) {
      throw new Error(`${prefix}${at}: draft is array(length=${draft.length}), read is ${valueShapeForError(read)}`);
    }
    if (read.length < draft.length) {
      throw new Error(
        `${prefix}${at}: read array is shorter than draft (${read.length} < ${draft.length}); read cannot satisfy every draft index.`,
      );
    }
    for (let i = 0; i < draft.length; i++) {
      assertDraftSubtreeMatchesReadAt(draft[i], read[i], `${path}[${i}]`, opts);
    }

    return;
  }

  if (isPlainRecord(draft)) {
    if (!isPlainRecord(read)) {
      const hint = leafMismatchHint(draft, read);
      throw new Error(
        `${prefix}${at}: cannot recurse into subtree — draft is ${valueShapeForError(draft)}, read is ${valueShapeForError(read)}.${
          hint ? ` ${hint}` : ""
        }`,
      );
    }
    for (const key of Object.keys(draft)) {
      const dv = draft[key];
      if (skipUndefinedInDraft && dv === undefined) {
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(read, key)) {
        throw new Error(
          `${prefix}${path ? `${path}.${key}` : key}: key present in draft but missing on read (server response has no this property).`,
        );
      }
      assertDraftSubtreeMatchesReadAt(dv, read[key], path ? `${path}.${key}` : key, opts);
    }

    return;
  }

  if (!isDeepStrictEqual(draft, read)) {
    const hint = leafMismatchHint(draft, read);
    throw new Error(
      `${prefix}${at}: leaf values differ.\n  draft: ${valueShapeForError(draft)}\n  read:  ${valueShapeForError(read)}\n  util.isDeepStrictEqual: expected ${JSON.stringify(draft)} — actual ${JSON.stringify(read)}${
        hint ? `\n  ${hint}` : ""
      }`,
    );
  }
}

/**
 * Рекурсивно обходит **все** поля `draft` (plain object + массивы) и требует то же значение
 * у `read` по тем же путям: лишние поля на сервере не проверяются.
 *
 * Листья и «не plain» узлы сравниваются через `util.isDeepStrictEqual` (даты, `null`, числа и т.д.).
 * В `draft` допускаются только JSON-подобные структуры (без циклов, без `Map`/`Set` в типичных примерах).
 */
export function assertExampleDraftSubtreeMatchesRead(
  draft: unknown,
  read: unknown,
  options?: AssertDraftSubtreeMatchesReadOptions,
): void {
  const prefix = options?.context ? `${options.context}: ` : "";
  const skipUndefinedInDraft = options?.skipUndefinedInDraft !== false;
  assertDraftSubtreeMatchesReadAt(draft, read, "", { prefix, skipUndefinedInDraft });
}

export type ExampleSavedDraftSubtreeIgnoringMetaAndRidOptions = {
  /** `context` для {@link assertExampleDraftSubtreeMatchesRead} */
  subtreeContext?: string;
  /** Подпись проверки в {@link assertExampleSavedMatchesServer} */
  label?: string;
};

/**
 * Одна запись для {@link assertExampleSavedMatchesServer}: клон draft без полей `meta` и `rid`, затем рекурсивное сравнение с ответом сервера.
 * Общий паттерн для item-примеров (контакты, заметки, …), где во вложениях есть клиентский `rid` или серверный `meta`.
 */
export function exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid<S, R>(
  options?: ExampleSavedDraftSubtreeIgnoringMetaAndRidOptions,
): ExampleSavedRoundTripCheck<S, R> {
  const subtreeContext = options?.subtreeContext;
  const label = options?.label ?? "рекурсивная сверка поддерева draft с ответом сервера (в ожидании вычищены meta/rid)";

  return {
    label,
    expected: (draft) => omitMetaAndRidDeep(structuredClone(draft as unknown)),
    actual: (fromServer) => fromServer,
    equals: (expected, actual) => {
      assertExampleDraftSubtreeMatchesRead(expected, actual, { context: subtreeContext });

      return true;
    },
  };
}
