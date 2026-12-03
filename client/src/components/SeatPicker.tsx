import type { Seat, SeatMap } from '../types';

export function SeatPicker({
  hall,
  selected,
  busy,
  onSelect,
}: {
  hall: SeatMap;
  selected: Seat | null;
  busy: boolean;
  onSelect: (seat: Seat) => void;
}) {
  const numbers = Array.from({ length: hall.seatsPerRow }, (_, index) => index + 1);
  const aisle = Math.ceil(numbers.length / 2);
  const banks = [numbers.slice(0, aisle), numbers.slice(aisle)];
  return (
    <fieldset className="af-hall" disabled={busy}>
      <legend>Тестовый зал</legend>
      <p className="af-hall-stage">Сцена</p>
      <div className="af-hall-rows">
        {Array.from({ length: hall.rowCount }, (_, index) => {
          const row = index + 1;
          return (
            <div className="af-hall-row" key={row}>
              <span className="af-hall-row-number" aria-hidden="true">{row}</span>
              {banks.map((bank, side) => (
                <div className="af-seat-bank" key={side}>
                  {bank.map((number) => {
                    const occupied = hall.occupied.some((seat) => seat.row === row && seat.number === number);
                    const pressed = selected?.row === row && selected.number === number;
                    return (
                      <button
                        className="af-seat"
                        key={number}
                        type="button"
                        disabled={occupied}
                        data-seat-state={occupied ? 'occupied' : pressed ? 'selected' : 'free'}
                        aria-pressed={pressed}
                        aria-label={'Ряд ' + row + ', место ' + number + (occupied ? ', занято' : '')}
                        onClick={() => onSelect({ row, number })}
                      >
                        {number}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="af-hall-key">
        <span><i data-seat-state="free" /> Свободно</span>
        <span><i data-seat-state="selected" /> Выбрано</span>
        <span><i data-seat-state="occupied" /> Занято</span>
      </div>
    </fieldset>
  );
}
