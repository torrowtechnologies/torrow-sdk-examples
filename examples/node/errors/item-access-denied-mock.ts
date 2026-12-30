/**
 * Автономное демо отказов чтения и записи: подставной fetch, без сети и токенов.
 * HTTP-статусы и тела ниже — фикстуры, а не гарантия ответа живого сервера.
 * @exampleMutates false
 */
import assert from "node:assert/strict";
import {
  OperationType,
  ParticipantState,
  ItemContentType,
  ApiErrorName,
  TorrowClient,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  type NoteItem,
} from "@torrow/sdk-client";
import { getNoteContentAccess, hasItemAccessOperation } from "../_shared/item-content-access.js";

async function main(): Promise<void> {
  // Проверяем тот же классификатор, который использует живой пример.
  // Наличие ReadItem само по себе не подтверждает полноту содержимого.
  const successfulResponses: NoteItem[] = [
    {
      data: "",
      personalInfo: {
        itemContentType: ItemContentType.NoRights,
        operationList: [OperationType.RequestAccessToItem],
      },
    },
    {
      data: "",
      personalInfo: {
        itemContentType: ItemContentType.NoRights,
        participantState: ParticipantState.Requested,
        operationList: [],
      },
    },
    {
      personalInfo: { itemContentType: ItemContentType.Full, operationList: [OperationType.ReadItem] },
      data: "Visible content",
    },
    {
      data: "",
      personalInfo: {
        itemContentType: ItemContentType.SubscriptionIsNotValid,
        operationList: [OperationType.ReadItem],
      },
    },
    { data: "" },

    // Серверный тест NoRights сохраняет ReadItem; обрезка не фильтрует operationList.
    {
      data: "",
      personalInfo: {
        itemContentType: ItemContentType.NoRights,
        operationList: [OperationType.ReadItem, OperationType.UpdateItem],
      },
    },

    // Full и список операций формируются отдельно, в том числе для гостевого доступа.
    { personalInfo: { itemContentType: ItemContentType.Full, operationList: [] }, data: "Guest content" },
    {
      data: "",
      personalInfo: { itemContentType: "Unknown", operationList: [OperationType.ReadItem] },
    } as unknown as NoteItem,
    {
      data: "",
      personalInfo: {
        itemContentType: ItemContentType.Full,
        operationList: [OperationType.ReadItem, OperationType.UpdateItem],
      },
    },
  ];
  for (const [index, body] of successfulResponses.entries()) {
    let requests = 0;
    const client = new TorrowClient({
      fetch: async () => {
        requests += 1;

        return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
      },
    });
    const note = await client.notes.get("mock-note-id");
    const contentAccess = getNoteContentAccess(note);
    const canRead = contentAccess === ItemContentType.Full;
    const canRequest = hasItemAccessOperation(note, OperationType.RequestAccessToItem);
    const canUpdate = hasItemAccessOperation(note, OperationType.UpdateItem);
    assert.equal(canRead, [2, 6, 8].includes(index));
    assert.equal(canRequest, index === 0);
    assert.equal(canUpdate, [5, 8].includes(index));
    if (index === 5) {
      assert.equal(contentAccess, ItemContentType.NoRights);
    }
    if (index === 3) {
      assert.equal(contentAccess, ItemContentType.SubscriptionIsNotValid);
    }
    if (index === 4) {
      assert.equal(contentAccess, undefined);
    }
    if (index === 7) {
      assert.equal(contentAccess, ItemContentType.NoRights);
    }
    assert.equal(requests, 1, "Чтение само не отправляет запрос доступа");
    console.log(`HTTP 200, fixture ${index}: canRead=${canRead}, canRequest=${canRequest}`);
  }

  // Отдельное действие пользователя: запрос может оставить ожидание или вернуть Accepted.
  for (const state of [ParticipantState.Requested, ParticipantState.Accepted]) {
    const client = new TorrowClient({
      fetch: async (_input, init) => {
        assert.equal(init?.method, "PUT");
        assert.equal(init?.body, JSON.stringify("selected-profile-id"));

        return new Response(JSON.stringify({ participantState: state }), {
          headers: { "content-type": "application/json" },
        });
      },
    });
    const participation = await client.notes.requestAccess("mock-note-id", "selected-profile-id");
    assert.equal(participation.participantState, state);
    console.log(`requestAccess: ${participation.participantState}; после Accepted нужно новое чтение`);
  }

  // Отказ в доступе — одна проверка категории: её дают и статус 403, и известное имя отказа при любом статусе
  // (часть отказов сервер отдаёт с 500). Остальные ошибки не поглощаются.
  for (const fixture of [
    { status: 403, name: ApiErrorName.NoRightsToElements, denied: true },
    { status: 500, name: ApiErrorName.NoRightsToElements, denied: true },
    { status: 400, name: ApiErrorName.NoRightsToElements, denied: true },
    { status: 403, name: "OTHER_FORBIDDEN_REASON", denied: true },
    { status: 401, name: "UNAUTHORIZED", denied: false },
    { status: 404, name: "NOT_FOUND", denied: false },
    { status: 500, name: "INTERNAL_ERROR", denied: false },
  ]) {
    let requests = 0;
    const client = new TorrowClient({
      fetch: async () => {
        requests += 1;

        return new Response(JSON.stringify({ name: fixture.name }), {
          status: fixture.status,
          headers: { "content-type": "application/json" },
        });
      },
    });

    for (const operation of [
      () => client.notes.get("mock-note-id"),
      () => client.notes.update({ id: "mock-note-id", name: "Changed name", data: "" }, { versionToCheck: 1 }),
    ]) {
      let handled = false;
      try {
        try {
          await operation();
          assert.fail("Ожидалась ошибка HTTP");
        } catch (error: unknown) {
          if (error instanceof TorrowSdkError && error.category === TorrowSdkErrorCategory.AccessDenied) {
            handled = true;

            // В UI чтение заменяется экраном отказа; при записи сохраняется введённый текст.
          } else {
            throw error;
          }
        }
      } catch (error: unknown) {
        // Только стенд перехватывает остальные HTTP-ошибки для проверки проброса.
        assert(error instanceof TorrowSdkError);

        // Ответ сервера публичен: исходное имя доступно и вне каталога ApiErrorName.
        assert.equal(error.serverError?.name, fixture.name);
        assert.equal(fixture.denied, false);
      }
      assert.equal(handled, fixture.denied);
    }
    assert.equal(requests, 2, "Каждая операция выполняется один раз, без retry");
    console.log(`HTTP ${fixture.status}, ${fixture.name}: чтение и запись проверены`);
  }
}

main().catch(() => {
  console.error("Проверка обработки ошибок не прошла.");
  process.exitCode = 1;
});
