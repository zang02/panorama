import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api } from '../../api/client';
import { Button, EmptyState, Spinner, Table, TBody, Td, Th, THead, Tr, useToast } from '../../ui';
import { PageHeader } from '../PageHeader';
import { downloadFile, errorText, FINISH_SHORT, keys, ok, useComplexes } from '../api';

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export function LeadsPage() {
  const toast = useToast();
  const complexes = useComplexes();
  const leads = useQuery({ queryKey: keys.leads, queryFn: async () => ok(await api.GET('/leads', { params: { query: {} } })) });
  const nameOf = (id: string) => complexes.data?.find((c) => c.id === id)?.name ?? id;
  const fmt = (s: string) => new Date(s).toLocaleString('ru-RU');

  function exportCsv() {
    const rows = leads.data ?? [];
    const head = ['Дата', 'ЖК', 'Объект', 'Отделка', 'Имя', 'Телефон', 'Комментарий'];
    const body = rows.map((l) => [fmt(l.createdAt), nameOf(l.complexId), l.unitId, l.finish ? FINISH_SHORT[l.finish] : '', l.name, l.phone, l.comment ?? ''].map(csvCell).join(';'));
    // BOM, чтобы Excel открыл кириллицу в UTF-8
    downloadFile('zayavki.csv', '﻿' + [head.map(csvCell).join(';'), ...body].join('\r\n'), 'text/csv;charset=utf-8');
    toast.show(`Выгружено заявок: ${rows.length}`);
  }

  return (
    <>
      <PageHeader title="Заявки">
        <Button onClick={exportCsv} disabled={!leads.data?.length}>
          <Download className="size-4" aria-hidden="true" /> Выгрузить CSV
        </Button>
      </PageHeader>
      {leads.isLoading ? (
        <Spinner showLabel />
      ) : leads.error ? (
        <EmptyState title="Не удалось загрузить заявки" text={errorText(leads.error)} />
      ) : !leads.data?.length ? (
        <EmptyState title="Заявок пока нет" text="Они появятся, когда покупатели оставят их на витрине." />
      ) : (
        <Table caption="Заявки">
          <THead>
            <tr>
              <Th>Дата</Th>
              <Th>ЖК</Th>
              <Th>Объект</Th>
              <Th>Отделка</Th>
              <Th>Имя</Th>
              <Th>Телефон</Th>
              <Th>Комментарий</Th>
            </tr>
          </THead>
          <TBody>
            {leads.data.map((l) => (
              <Tr key={l.id}>
                <Td className="whitespace-nowrap">{fmt(l.createdAt)}</Td>
                <Td>{nameOf(l.complexId)}</Td>
                <Td className="font-mono text-xs text-slate-400">{l.unitId}</Td>
                <Td data-testid="lead-finish">{l.finish ? FINISH_SHORT[l.finish] ?? l.finish : '—'}</Td>
                <Td>{l.name}</Td>
                <Td className="whitespace-nowrap">{l.phone}</Td>
                <Td className="max-w-xs truncate">{l.comment}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </>
  );
}
