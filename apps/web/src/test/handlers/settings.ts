import { http, HttpResponse } from 'msw';
import { API } from '../api';
import { publicSettingsResponse, type PublicSettings } from '../contracts';
import { makeCompanySettings } from '../factories';

export function createSettingsHandlers(settings: PublicSettings = makeCompanySettings()) {
  return [
    http.get(`${API}/settings/public`, () =>
      HttpResponse.json(publicSettingsResponse.parse(settings)),
    ),
  ];
}

export const settingsHandlers = createSettingsHandlers();
