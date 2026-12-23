import { http, HttpResponse } from 'msw';
import { API } from '../api';
import { customFieldsResponse, type CustomField } from '../contracts';
import { makeCustomField } from '../factories';

export function createCustomFieldsHandlers(items: CustomField[] = [makeCustomField()]) {
  return [
    http.get(`${API}/custom-fields`, () =>
      HttpResponse.json(customFieldsResponse.parse({ items })),
    ),
  ];
}

export const customFieldsHandlers = createCustomFieldsHandlers();
