import { ServiceType } from "@torrow/sdk-client";
import type { DemoBookingPlan, DemoServiceSpec } from "../demo-service.js";

/** Заявка на ремонт без времени и ресурсов. */
export const appealSpec: DemoServiceSpec = {
  id: "appeal",
  story: "Заявка на диагностику стиральной машины; исполнитель согласует время позже.",
  serviceName: "SDK заявка на ремонт",
  serviceType: ServiceType.Appeal,
  groups: [],
  resources: [],
  wizardSteps: [],
};

export const appealBookingPlan: DemoBookingPlan = [];
