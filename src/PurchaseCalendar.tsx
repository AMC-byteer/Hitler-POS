import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Modal } from './ui';
import { purchaseCalendarIndex, purchaseDateKey, purchaseMonthDays } from './lib/purchase-calendar';

const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function PurchaseCalendar({ purchases, selectedDate, onSelect, onClose }: {
  purchases: { date: string; quantity: number }[];
  selectedDate: string;
  onSelect: (date: string) => void;
  onClose: () => void;
}) {
  // Always index the entire archive, independent of This Week, search, or payment filters.
  const index = useMemo(() => purchaseCalendarIndex(purchases), [purchases]);
  const [requestedMonth, setRequestedMonth] = useState(() => index.dates.has(selectedDate) ? selectedDate.slice(0, 7) : index.months.at(-1) ?? '');
  const monthKey = index.months.includes(requestedMonth) ? requestedMonth : index.months.at(-1) ?? '';
  const monthIndex = index.months.indexOf(monthKey);
  const [year, month] = monthKey.split('-');
  const monthsInYear = index.months.filter(key => key.startsWith(year + '-'));
  const { offset, days } = purchaseMonthDays(monthKey);
  const datesInMonth = [...index.dates.entries()].filter(([key]) => key.startsWith(monthKey + '-'));
  const entriesInMonth = datesInMonth.reduce((sum, [,value]) => sum + value.entries, 0);
  const today = purchaseDateKey(new Date().toISOString());

  return <Modal title="Purchase Calendar" onClose={onClose}>
    <div className="purchase-calendar">
      <div className="purchase-calendar-intro"><CalendarDays size={23}/><p>Browse your full purchase history. Choose a year and month, then select a highlighted purchase date to open its report.</p></div>
      {!index.months.length ? <div className="empty"><CalendarDays size={34}/><h3>No purchase dates yet</h3><p>Saved purchases will appear here automatically.</p></div> : <>
        <div className="purchase-calendar-navigation">
          <button type="button" className="icon-btn" aria-label="Previous purchase month" disabled={monthIndex <= 0} onClick={() => setRequestedMonth(index.months[monthIndex - 1])}><ChevronLeft size={20}/></button>
          <label><span className="sr-only">Purchase calendar year</span><select value={year} onChange={event => {
            const monthsForYear = index.months.filter(key => key.startsWith(event.target.value + '-'));
            setRequestedMonth(monthsForYear.find(key => key.endsWith('-' + month)) ?? monthsForYear.at(-1)!);
          }}>{index.years.map(value => <option key={value}>{value}</option>)}</select></label>
          <label><span className="sr-only">Purchase calendar month</span><select value={monthKey} onChange={event => setRequestedMonth(event.target.value)}>{monthsInYear.map(key => <option key={key} value={key}>{monthNames[Number(key.slice(5)) - 1]}</option>)}</select></label>
          <button type="button" className="icon-btn" aria-label="Next purchase month" disabled={monthIndex >= index.months.length - 1} onClick={() => setRequestedMonth(index.months[monthIndex + 1])}><ChevronRight size={20}/></button>
        </div>
        <h3 className="purchase-calendar-month">{monthNames[Number(month) - 1]} {year}</h3>
        <div className="purchase-calendar-grid" aria-label={`Purchase dates for ${monthNames[Number(month) - 1]} ${year}`}>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <span className="purchase-calendar-weekday" key={day}>{day}</span>)}
          {Array.from({ length: offset }, (_, i) => <span aria-hidden="true" key={'blank-' + i}/>)}
          {days.map(key => {
            const record = index.dates.get(key);
            const day = Number(key.slice(-2));
            return record ? <button type="button" key={key} className={`purchase-calendar-day purchased ${key === selectedDate ? 'selected' : ''}`}
              aria-label={`${new Date(key + 'T12:00:00').toLocaleDateString('en-IN', {day: 'numeric', month: 'long', year: 'numeric'})}, ${record.entries} purchase ${record.entries === 1 ? 'entry' : 'entries'}`}
              aria-pressed={key === selectedDate} aria-current={key === today ? 'date' : undefined}
              title={`${record.entries} entries · ${record.quantity} pieces`}
              onClick={() => onSelect(key)}><b>{day}</b><small>{record.entries} {record.entries === 1 ? 'entry' : 'entries'}</small></button>
              : <span className="purchase-calendar-day unavailable" key={key} aria-label={`${day}, no purchases`}>{day}</span>;
          })}
        </div>
        <div className="purchase-calendar-legend"><span><i/> Purchase recorded</span><span>{datesInMonth.length} purchase {datesInMonth.length === 1 ? 'date' : 'dates'} · {entriesInMonth} {entriesInMonth === 1 ? 'entry' : 'entries'}</span></div>
        <p className="purchase-calendar-note">Only purchase dates can be selected. Month arrows skip months without purchases; the year list includes every recorded year.</p>
        <Button variant="outline" className="full" onClick={() => setRequestedMonth(index.months.at(-1)!)}>Jump to latest purchase month</Button>
      </>}
    </div>
  </Modal>;
}
