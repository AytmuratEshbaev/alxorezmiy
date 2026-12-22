import { useTranslations } from 'next-intl';
import EmptyState from '@/components/ui/EmptyState';
import type { CertificateItem } from '@/types';

const TYPE_ORDER = ['ielts', 'sat', 'cefr', 'milliy'] as const;

const SUBJECT_ORDER = [
  'english',
  'math',
  'uzbek',
  'history',
  'biology',
  'chemistry',
  'russian',
  'karakalpak',
  'physics',
] as const;

const KNOWN_SUBJECTS = new Set<string>(SUBJECT_ORDER);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatIssuedAt(val: string): string {
  const [y, m, d] = val.split('-');
  return `${d}.${m}.${y}`;
}

function currentClass(
  gradYear: number,
  letter: string,
  now: Date
): { kind: 'class'; label: string } | { kind: 'graduate' } | null {
  if (gradYear <= 0) return null;
  const endYear = now.getMonth() >= 8 ? now.getFullYear() + 1 : now.getFullYear();
  const grade = 11 - (gradYear - endYear);
  if (grade > 11) return { kind: 'graduate' };
  if (grade < 1) return null;
  const label = letter ? `${grade}-${letter}` : `${grade}`;
  return { kind: 'class', label };
}

export default function CertificatesSection({ items }: { items: CertificateItem[] }) {
  const t = useTranslations('certificates');
  const now = new Date();

  if (items.length === 0) {
    return (
      <EmptyState
        icon="trophy"
        title={t('empty_title')}
        text={t('empty_text')}
      />
    );
  }

  const grouped = new Map<string, CertificateItem[]>();
  for (const item of items) {
    const key = item.type || 'milliy';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(item);
  }

  const stats = TYPE_ORDER.filter((type) => (grouped.get(type)?.length ?? 0) > 0).map((type) => ({
    key: type,
    label: t(`types.${type}` as never),
    count: grouped.get(type)!.length,
  }));

  const groupKeys = [
    ...TYPE_ORDER.filter((type) => (grouped.get(type)?.length ?? 0) > 0),
    ...Array.from(grouped.keys()).filter(
      (k) => !TYPE_ORDER.includes(k as (typeof TYPE_ORDER)[number])
    ),
  ];

  function renderRow(item: CertificateItem, showSubject: boolean) {
    const subjectLabel =
      item.subject && KNOWN_SUBJECTS.has(item.subject)
        ? t(`subjects.${item.subject}` as never)
        : item.subject;
    const cls = currentClass(item.gradYear, item.classLetter, now);

    return (
      <li key={item.id} className="cert-row">
        <div className="cert-student-info">
          <strong className="cert-student">{item.student}</strong>
          {cls ? (
            <span className="cert-class">
              {cls.kind === 'graduate'
                ? t('graduate')
                : t('class_label', { cls: cls.label })}
            </span>
          ) : null}
          {showSubject && subjectLabel ? (
            <span className="cert-subject">{subjectLabel}</span>
          ) : null}
        </div>
        <div className="cert-meta">
          {item.score ? (
            <span className="cert-badge">{item.score}</span>
          ) : null}
          {item.issuedAt && DATE_RE.test(item.issuedAt) ? (
            <time className="cert-year" dateTime={item.issuedAt}>
              {formatIssuedAt(item.issuedAt)}
            </time>
          ) : item.year ? (
            <span className="cert-year">{item.year}</span>
          ) : null}
        </div>
      </li>
    );
  }

  return (
    <div className="cert-section">
      {stats.length > 0 && (
        <div className="cert-stats">
          {stats.map(({ key, label, count }) => (
            <div key={key} className="cert-stat-chip">
              <span className="cert-stat-count">{count}</span>
              <span className="cert-stat-label">{label}</span>
            </div>
          ))}
        </div>
      )}

      {groupKeys.map((groupKey) => {
        const groupItems = grouped.get(groupKey) || [];
        const isKnown = TYPE_ORDER.includes(groupKey as (typeof TYPE_ORDER)[number]);
        const typeLabel = isKnown ? t(`types.${groupKey}` as never) : groupKey;

        if (groupKey === 'milliy') {
          const subGroups = new Map<string, CertificateItem[]>();
          for (const item of groupItems) {
            const subj = item.subject || '';
            if (!subGroups.has(subj)) subGroups.set(subj, []);
            subGroups.get(subj)!.push(item);
          }

          const otherSubjects = Array.from(subGroups.keys()).filter(
            (s) => !KNOWN_SUBJECTS.has(s) && s !== ''
          );
          const hasEmpty = subGroups.has('');

          const subjectKeys = [
            ...SUBJECT_ORDER.filter((s) => subGroups.has(s)),
            ...otherSubjects,
            ...(hasEmpty ? [''] : []),
          ];

          return (
            <div key={groupKey} className="cert-group">
              <h3 className="cert-group-title">
                {typeLabel} <span className="cert-group-count">({groupItems.length})</span>
              </h3>
              {subjectKeys.map((subjKey) => {
                const subItems = subGroups.get(subjKey) || [];
                const subjectTitle = KNOWN_SUBJECTS.has(subjKey)
                  ? t(`subjects.${subjKey}` as never)
                  : subjKey;

                return (
                  <div key={subjKey} className="cert-subgroup">
                    <h4 className="cert-subgroup-title">
                      {subjectTitle}{' '}
                      <span className="cert-group-count">({subItems.length})</span>
                    </h4>
                    <ul className="cert-list">
                      {subItems.map((item) => renderRow(item, false))}
                    </ul>
                  </div>
                );
              })}
            </div>
          );
        }

        return (
          <div key={groupKey} className="cert-group">
            <h3 className="cert-group-title">
              {typeLabel} <span className="cert-group-count">({groupItems.length})</span>
            </h3>
            <ul className="cert-list">
              {groupItems.map((item) => renderRow(item, true))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
