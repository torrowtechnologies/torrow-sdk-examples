import { describe, expect, it, vi } from "vitest";
import {
  CaseActionTriggerType,
  CaseActionType,
  CaseState,
  CommunicationType,
  generateRid,
  InformationFieldRequirementType,
  InformationFieldType,
  TorrowClient,
  UserType,
  type InformationFieldRequirements,
} from "@torrow/sdk-client";

/** Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM). */
const CLIENT_FIELD_REQUIREMENTS: InformationFieldRequirements = {
  participateFieldRequirementList: [
    {
      participationFieldType: InformationFieldType.FullName,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: "ФИО",
    },
    {
      participationFieldType: InformationFieldType.MainEmail,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: "Email",
    },
  ],
};

describe("browser RID contract", () => {
  it("exports generateRid and normalizes all seven nested structures without mutating input", async () => {
    expect(generateRid()).toMatch(/^[0-9a-f]{24}$/);
    const sentBodies: unknown[] = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      sentBodies.push(JSON.parse(String(init?.body)));

      return Response.json({});
    });
    const client = new TorrowClient({ baseUrl: "https://api.test", fetch: fetchMock });
    const contact = {
      addresses: [{ addressName: "browser" }],
      communications: [{ type: CommunicationType.Email, value: "browser@example.test" }],
      dates: [{ name: "browser date" }],
    };
    const service = {
      name: "Browser RID",
      participateFieldRequirements: CLIENT_FIELD_REQUIREMENTS,
      schedule: {
        scheduleRanges: [{ beginning: new Date("2030-01-01T10:00:00Z"), ending: new Date("2030-01-01T11:00:00Z") }],
        scheduleRangeExceptions: {
          excludedTimeRanges: [{ begin: new Date("2030-01-02T10:00:00Z"), end: new Date("2030-01-02T11:00:00Z") }],
        },
      },
      caseActionList: [
        {
          // RequestFeedback SDK отклоняет до HTTP (сервер его не исполняет), поэтому — допустимый ChangeCase;
          // относительный триггер EndTime требует целое relativeTime.
          type: CaseActionType.ChangeCase,
          caseChangeProperties: { state: CaseState.Waiting },
          trigger: { type: CaseActionTriggerType.EndTime, relativeTime: 0 },
          caseParticipantFilter: { userType: UserType.Any },
        },
      ],
    };
    const reminders = [{ name: "Browser reminder" }];
    const before = structuredClone({ contact, service, reminders });

    await client.contacts.create(contact);
    await client.services.create(service);
    await client.notes.updateReminders("note", reminders);

    expect({ contact, service, reminders }).toEqual(before);
    const [sentContact, sentService, sentReminders] = sentBodies as [
      {
        addresses: Array<{ rid: string }>;
        communications: Array<{ rid: string }>;
        dates: Array<{ rid: string }>;
      },
      {
        schedule: {
          scheduleRanges: Array<{ rid: string }>;
          scheduleRangeExceptions: { excludedTimeRanges: Array<{ rid: string }> };
        };
        caseActionList: Array<{ rid: string }>;
      },
      Array<{ rid: string }>,
    ];
    for (const rid of [
      sentContact.addresses[0].rid,
      sentContact.communications[0].rid,
      sentContact.dates[0].rid,
      sentService.schedule.scheduleRanges[0].rid,
      sentService.schedule.scheduleRangeExceptions.excludedTimeRanges[0].rid,
      sentService.caseActionList[0].rid,
      sentReminders[0].rid,
    ]) {
      expect(rid).toMatch(/^[0-9a-f]{24}$/);
    }
  });
});
