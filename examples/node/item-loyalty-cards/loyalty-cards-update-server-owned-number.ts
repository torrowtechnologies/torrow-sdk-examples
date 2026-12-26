/**
 * Серверный номер карты: raw PUT с другим номером, null и без ключа сохраняет исходное значение.
 * Каждый шаг меняет контактное поле и проверяет ACK и независимый GET; затем очищает свои данные.
 * @exampleMutates true
 */
import {
  ItemContentType,
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  InformationFieldType,
  LoyaltyCardIssueType,
  AnyoneAccess,
  Discriminator,
  TorrowSdkError,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import type { paths } from "@torrow/sdk-client/openapi";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const SYSTEM_DRAFT: LoyaltySystemItemForCreateOrUpdate = {
  name: "SDK server-owned card number (temp)",
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyAllowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyAllowed,
};

/** Варианты совместимого wire-входа; UX update/patch SDK не отправляют номер. */
enum NumberInput {
  /** Непустой объект с заведомо другим fullNumber. */
  Different = "different",
  /** Явный null в JSON. */
  Null = "null",
  /** Собственный ключ полностью отсутствует в теле. */
  Omitted = "omitted",
}

/** Независимое контактное значение доказывает применение каждого полного PUT. */
interface Scenario {
  /** Способ передачи deprecated номера в raw PUT. */
  input: NumberInput;
  /** Новое значение FullName держателя для проверки ACK/GET. */
  holder: string;
}

const SCENARIOS: readonly Scenario[] = [
  { input: NumberInput.Different, holder: "SDK raw number object holder" },
  { input: NumberInput.Null, holder: "SDK raw number null holder" },
  { input: NumberInput.Omitted, holder: "SDK raw number omitted holder" },
];

/**
 * Полный wire PUT из OpenAPI paths: id/meta задают цель/CAS, contactInformation — держателя,
 * остальные унаследованные поля сохраняют свежий снимок; cardNumber допускает deprecated null.
 * В отличие от ответа `raw.get` использует request-схему и явный полиморфный subtype.
 */
type RawLoyaltyCardUpdateBody = NonNullable<
  paths["/api/v1/loyaltycards/{torrowId}"]["put"]["requestBody"]
>["content"]["application/json"] & {
  /** Полиморфный тип корневой карты для серверного JSON parser. */
  discriminator: Discriminator.LoyaltyCardItem;
};

/** Сообщения assertions содержат только фиксированный безопасный текст. */
class NumberAcceptanceError extends Error {}

function check(value: unknown, message: string): asserts value {
  if (!value) {
    throw new NumberAcceptanceError(message);
  }
}

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-cards-update-server-owned-number",
  });
  const profileId = (await client.user.profiles.list())[0]?.id;
  check(profileId, "Нужен профиль текущего пользователя");
  const preparedSystemId = client.loyalty.systems.generateId(profileId);
  let systemId: string | undefined;
  let cardId: string | undefined;
  let contactId: string | undefined;
  let uncertainWrite = false;
  let failed = false;
  let primaryFailure: unknown;
  let stage = "Создание программы";
  console.log("Временные данные:", JSON.stringify({ systemId: preparedSystemId }));
  try {
    // Сохраняем известные ID сразу после подтверждённого ACK; потеря ACK запрещает автоматическую очистку.
    uncertainWrite = true;
    const created = await client.loyalty.systems.create({ ...SYSTEM_DRAFT, id: preparedSystemId }, { profileId });
    check(created.id === preparedSystemId, "Создание программы не подтвердило ожидаемый ID");
    systemId = created.id;
    uncertainWrite = false;

    stage = "Выпуск карты";
    uncertainWrite = true;
    const issued = await client.loyalty.systems.createLoyaltyCard(systemId, {
      profileId,
      contactInformation: {
        fields: [{ participationFieldType: InformationFieldType.FullName, value: "SDK initial raw number holder" }],
      },
    });
    check(issued.id, "Выпуск карты не подтвердил ID");
    cardId = issued.id;
    contactId = issued.contactId ?? undefined;

    // Если ACK не содержит Contact, сначала узнаём его через GET, иначе cleanup мог бы оставить сироту.
    uncertainWrite = contactId === undefined;

    // Шаблон пути OpenAPI: torrowId подставляет SDK, тип ответа выводится из операции.
    const cardPath = { torrowId: cardId };

    stage = "Исходный номер и принадлежность";
    const original = await client.raw.get("/api/v1/loyaltycards/{torrowId}", { path: cardPath });
    check(original.id === cardId && original.loyaltySystemId === systemId, "Не подтверждена исходная принадлежность");
    check(original.contactId, "Нет автоматически созданного Contact");
    contactId = original.contactId;
    uncertainWrite = false;
    check(
      typeof original.cardNumber?.fullNumber === "string" &&
        original.cardNumber.fullNumber.length > 0 &&
        typeof original.cardNumber.sequenceNumber === "number" &&
        Number.isSafeInteger(original.cardNumber.sequenceNumber),
      "Сервер не назначил полный номер карты",
    );
    const originalNumber = { ...original.cardNumber };
    console.log("Карта выпущена, номер назначен:", JSON.stringify({ cardId, contactId }));

    for (const scenario of SCENARIOS) {
      stage = `raw PUT ${scenario.input}`;

      // PUT является полным replacement: новое тело собираем из свежего wire-снимка, не из UX write-типа.
      const before = await client.raw.get("/api/v1/loyaltycards/{torrowId}", { path: cardPath });
      check(
        before.id === cardId && before.loyaltySystemId === systemId && before.contactId === contactId,
        "Изменилась идентичность или принадлежность карты",
      );
      const version = before.meta?.version;
      check(
        Number.isInteger(version) &&
          typeof version === "number" &&
          version > 0 &&
          before.personalInfo?.itemContentType === ItemContentType.Full &&
          before.personalInfo.operationList?.includes("UpdateItem"),
        "Нет полного снимка, права UpdateItem или пригодной CAS-версии",
      );
      check(
        before.cardNumber?.fullNumber === originalNumber.fullNumber &&
          before.cardNumber?.sequenceNumber === originalNumber.sequenceNumber,
        "Свежий снимок не сохранил исходный номер",
      );
      const contactFields = before.contactInformation?.fields;
      check(
        Array.isArray(contactFields) &&
          contactFields.some((field) => field.participationFieldType === InformationFieldType.FullName),
        "Нет исходного FullName держателя",
      );
      const body: RawLoyaltyCardUpdateBody = {
        ...before,
        discriminator: Discriminator.LoyaltyCardItem,
        meta: { ...before.meta, version },
        contactInformation: {
          ...before.contactInformation,
          fields: contactFields.map((field) =>
            field.participationFieldType === InformationFieldType.FullName
              ? { ...field, value: scenario.holder }
              : field,
          ),
        },
      };
      switch (scenario.input) {
        case NumberInput.Different:
          body.cardNumber = { ...originalNumber, fullNumber: `${originalNumber.fullNumber}-SDK-ignored` };
          break;
        case NumberInput.Null:
          body.cardNumber = null;
          break;
        case NumberInput.Omitted:
          delete body.cardNumber;
          check(!Object.hasOwn(body, "cardNumber"), "Omission должен полностью исключать ключ");
          break;
      }

      // Raw не фильтрует deprecated поле: этот запрос проверяет реальное серверное игнорирование номера.
      // Даже HTTP 500 после отправки может означать применённую запись; повтор и cleanup тогда запрещены.
      uncertainWrite = true;
      const ack = await client.raw.put("/api/v1/loyaltycards/{torrowId}", {
        path: cardPath,
        query: { checkVersion: true, isNeedAnnouncement: false },
        body,
      });
      check(ack.id === cardId, "PUT не подтвердил ожидаемый ID карты");
      uncertainWrite = false;
      const observed = await client.raw.get("/api/v1/loyaltycards/{torrowId}", { path: cardPath });
      for (const item of [ack, observed]) {
        check(
          item.id === cardId && item.loyaltySystemId === systemId && item.contactId === contactId,
          "ACK/GET не сохранил принадлежность и Contact",
        );
        check(
          item.contactInformation?.fields?.find(
            (field) => field.participationFieldType === InformationFieldType.FullName,
          )?.value === scenario.holder,
          "ACK/GET не подтвердил контактное поле",
        );
        check(
          item.cardNumber?.fullNumber === originalNumber.fullNumber &&
            item.cardNumber?.sequenceNumber === originalNumber.sequenceNumber,
          "ACK/GET не сохранил назначенный сервером номер",
        );
      }
      console.log(
        "raw PUT и независимый GET: OK",
        JSON.stringify({ input: scenario.input, version: observed.meta?.version }),
      );
    }
  } catch (cause: unknown) {
    failed = true;
    primaryFailure = cause;
    console.error("Этап проверки не пройден:", stage);
  }

  // После валидного ACK assertion FAIL не мешает очистке своих данных; исходный FAIL сохраняется.
  if (uncertainWrite) {
    console.error(
      "Исход записи не подтверждён; retry/cleanup запрещены:",
      JSON.stringify({ systemId: systemId ?? preparedSystemId, cardId, contactId }),
    );
  } else if (systemId) {
    try {
      if (cardId) {
        const card = await client.loyalty.cards.get(cardId);
        check(card.id === cardId && card.meta?.version, "Нет подтверждённой версии карты для cleanup");
        uncertainWrite = true;
        check(
          (await client.loyalty.cards.delete(cardId, {
            cascade: true,
            withPinnedItems: false,
            versionToCheck: card.meta.version,
          })) >= 1,
          "Удаление карты не подтверждено",
        );
        uncertainWrite = false;
      }

      // Contact выпуска является отдельным временным элементом; cascade карты не заменяет его удаления.
      if (contactId) {
        const contact = await client.contacts.get(contactId);
        check(contact.id === contactId && contact.meta?.version, "Нет подтверждённой версии Contact для cleanup");
        uncertainWrite = true;
        check(
          (await client.contacts.delete(contactId, {
            versionToCheck: contact.meta.version,
          })) >= 1,
          "Удаление Contact не подтверждено",
        );
        uncertainWrite = false;
      }
      const system = await client.loyalty.systems.get(systemId);
      check(system.id === systemId && system.meta?.version, "Нет подтверждённой версии программы для cleanup");
      uncertainWrite = true;
      check(
        (await client.loyalty.systems.delete(systemId, {
          versionToCheck: system.meta.version,
        })) >= 1,
        "Удаление программы не подтверждено",
      );
      uncertainWrite = false;
      console.log("Временные карта, Contact и программа удалены: OK");
    } catch (cause: unknown) {
      console.error("Cleanup остановлен без повторов:", JSON.stringify({ systemId, cardId, contactId }));
      if (!failed) {
        failed = true;
        primaryFailure = cause;
      }
    }
  }
  if (failed) {
    throw primaryFailure;
  }
  check(!uncertainWrite, "Cleanup не подтверждён");
  console.log("loyalty-cards-update-server-owned-number: object/null/omission, ACK/GET и cleanup — OK");
}

void main().catch((cause: unknown) => {
  console.error("loyalty-cards-update-server-owned-number — FAILED");
  console.error(
    cause instanceof TorrowSdkError
      ? cause.toJSON()
      : cause instanceof NumberAcceptanceError
        ? cause.message
        : "Не пройден этап проверки; смотрите безопасные ID и этап выше",
  );
  process.exitCode = 1;
});
