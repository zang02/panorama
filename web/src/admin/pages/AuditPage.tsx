import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { Badge, EmptyState, Spinner, Table, TBody, Td, Th, THead, Tr } from '../../ui';
import { PageHeader } from '../PageHeader';
import { errorText, keys, ok } from '../api';

const ACTION: Record<string, string> = { create: 'создание', update: 'изменение', delete: 'удаление', import: 'импорт', login: 'вход' };
const ENTITY: Record<string, string> = { complex: 'ЖК', building: 'корпус', unit: 'объект', env: 'район', asset: 'файл', lead: 'заявка', 'render-job': 'рендер' };

export function AuditPage() {
  const q = useQuery({ queryKey: keys.audit, queryFn: async () => ok(await api.GET('/audit', { params: { query: { limit: 200 } } })) });
  return (
    <>
      <PageHeader title="Журнал изменений" />
      {q.isLoading ? (
        <Spinner showLabel />
      ) : q.error ? (
        <EmptyState title="Журнал недоступен" text={errorText(q.error)} />
      ) : !q.data?.length ? (
        <EmptyState title="Записей нет" />
      ) : (
        <Table caption="Журнал изменений">
          <THead>
            <tr>
              <Th>Время</Th>
              <Th>Пользователь</Th>
              <Th>Действие</Th>
              <Th>Сущность</Th>
              <Th>Идентификатор</Th>
            </tr>
          </THead>
          <TBody>
            {q.data.map((a) => (
              <Tr key={a.id}>
                <Td className="whitespace-nowrap">{new Date(a.at).toLocaleString('ru-RU')}</Td>
                <Td>{a.user}</Td>
                <Td>
                  <Badge tone={a.action === 'delete' ? 'danger' : a.action === 'create' ? 'ok' : 'info'}>{ACTION[a.action] ?? a.action}</Badge>
                </Td>
                <Td>{ENTITY[a.entity] ?? a.entity}</Td>
                <Td className="font-mono text-xs text-slate-400">{a.entityId ?? '—'}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </>
  );
}
