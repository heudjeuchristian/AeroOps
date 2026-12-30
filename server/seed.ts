import { DEFAULT_SIM_DATE, formatMinutesToTime, parseTimeToMinutes } from '../shared/ops.ts';
import type {
  AirportState,
  BaggageItem,
  ConnectionLink,
  CrewShift,
  Flight,
  Gate,
  GroundEquipment,
  Incident,
  PassengerManifest,
  RunwayWeather,
  TurnaroundTask,
} from '../shared/types.ts';

const CURRENT_SIM_DATE = DEFAULT_SIM_DATE;
const CURRENT_SIM_TIME = '14:20';

function makeGates(): Gate[] {
  return [
    // Terminal A (Domestic & Regional) - 5 gates
    { id: 'G-A1', code: 'A1', terminal: 'A', supportedSizes: ['regional', 'narrow'], status: 'Operational', jetbridge: true, internationalCapable: false },
    { id: 'G-A2', code: 'A2', terminal: 'A', supportedSizes: ['regional', 'narrow'], status: 'Operational', jetbridge: true, internationalCapable: false },
    { id: 'G-A3', code: 'A3', terminal: 'A', supportedSizes: ['narrow'], status: 'Operational', jetbridge: true, internationalCapable: false },
    { id: 'G-A4', code: 'A4', terminal: 'A', supportedSizes: ['narrow'], status: 'Operational', jetbridge: true, internationalCapable: false },
    { id: 'G-A5', code: 'A5', terminal: 'A', supportedSizes: ['regional'], status: 'Operational', jetbridge: false, internationalCapable: false },
    // Terminal B (Mixed Trunk & Widebody) - 5 gates
    { id: 'G-B1', code: 'B1', terminal: 'B', supportedSizes: ['narrow', 'wide'], status: 'Operational', jetbridge: true, internationalCapable: true },
    { id: 'G-B2', code: 'B2', terminal: 'B', supportedSizes: ['narrow', 'wide'], status: 'Operational', jetbridge: true, internationalCapable: true },
    { id: 'G-B3', code: 'B3', terminal: 'B', supportedSizes: ['narrow'], status: 'Operational', jetbridge: true, internationalCapable: false },
    { id: 'G-B4', code: 'B4', terminal: 'B', supportedSizes: ['narrow'], status: 'Maintenance', jetbridge: true, internationalCapable: false },
    { id: 'G-B5', code: 'B5', terminal: 'B', supportedSizes: ['regional', 'narrow'], status: 'Operational', jetbridge: true, internationalCapable: false },
    // Terminal C (International Widebody) - 4 gates
    { id: 'G-C1', code: 'C1', terminal: 'C', supportedSizes: ['narrow', 'wide'], status: 'Operational', jetbridge: true, internationalCapable: true },
    { id: 'G-C2', code: 'C2', terminal: 'C', supportedSizes: ['wide'], status: 'Operational', jetbridge: true, internationalCapable: true },
    { id: 'G-C3', code: 'C3', terminal: 'C', supportedSizes: ['narrow', 'wide'], status: 'Operational', jetbridge: true, internationalCapable: true },
    { id: 'G-C4', code: 'C4', terminal: 'C', supportedSizes: ['wide'], status: 'Operational', jetbridge: true, internationalCapable: true },
  ];
}

function makeFlights(nowIso: string): Flight[] {
  const seed: Array<Omit<Flight, 'updatedAt' | 'flightDate'>> = [
    {
      id: 'FL-101', flightNumber: 'DL412', airline: 'Delta Air Lines', airlineCode: 'DL',
      direction: 'ARR', origin: 'ATL', destination: 'SFO',
      scheduledTime: '13:10', estimatedTime: '13:10', actualTime: '13:12', blockMinutes: 65,
      aircraftType: 'A321neo', aircraftSize: 'narrow', terminal: 'A', gateId: 'G-A1',
      status: 'Arrived', delayMinutes: 0, passengers: 184, baggageCount: 212, isInternational: false,
      notes: 'On blocks slightly ahead of buffer.',
    },
    {
      id: 'FL-102', flightNumber: 'UA208', airline: 'United Airlines', airlineCode: 'UA',
      direction: 'DEP', origin: 'SFO', destination: 'ORD',
      scheduledTime: '14:35', estimatedTime: '14:35', actualTime: null, blockMinutes: 70,
      aircraftType: 'B737 MAX 9', aircraftSize: 'narrow', terminal: 'A', gateId: 'G-A2',
      status: 'Boarding', delayMinutes: 0, passengers: 171, baggageCount: 194, isInternational: false,
      notes: 'Group 3 boarding active.',
    },
    {
      id: 'FL-103', flightNumber: 'AA184', airline: 'American Airlines', airlineCode: 'AA',
      direction: 'DEP', origin: 'SFO', destination: 'DFW',
      scheduledTime: '14:50', estimatedTime: '15:15', actualTime: null, blockMinutes: 70,
      aircraftType: 'A321', aircraftSize: 'narrow', terminal: 'A', gateId: 'G-A3',
      status: 'Delayed', delayMinutes: 25, passengers: 188, baggageCount: 221, isInternational: false,
      notes: 'Inbound crew swap delayed by 20 min.',
    },
    {
      id: 'FL-104', flightNumber: 'AS519', airline: 'Alaska Airlines', airlineCode: 'AS',
      direction: 'ARR', origin: 'SEA', destination: 'SFO',
      scheduledTime: '14:05', estimatedTime: '14:15', actualTime: null, blockMinutes: 55,
      aircraftType: 'E175', aircraftSize: 'regional', terminal: 'A', gateId: 'G-A5',
      status: 'Scheduled', delayMinutes: 10, passengers: 74, baggageCount: 82, isInternational: false,
      notes: 'Holding light spacing on 28R.',
    },
    {
      id: 'FL-105', flightNumber: 'B6124', airline: 'JetBlue', airlineCode: 'B6',
      direction: 'DEP', origin: 'SFO', destination: 'BOS',
      scheduledTime: '15:30', estimatedTime: '15:30', actualTime: null, blockMinutes: 70,
      aircraftType: 'A220-300', aircraftSize: 'narrow', terminal: 'A', gateId: 'G-A1',
      status: 'Scheduled', delayMinutes: 0, passengers: 132, baggageCount: 148, isInternational: false,
      notes: 'Standard turnaround window.',
    },
    {
      id: 'FL-106', flightNumber: 'WN876', airline: 'Southwest Airlines', airlineCode: 'WN',
      direction: 'ARR', origin: 'LAS', destination: 'SFO',
      scheduledTime: '14:40', estimatedTime: '14:40', actualTime: null, blockMinutes: 55,
      aircraftType: 'B737-800', aircraftSize: 'narrow', terminal: 'A', gateId: 'G-A4',
      status: 'Scheduled', delayMinutes: 0, passengers: 162, baggageCount: 175, isInternational: false,
      notes: 'Quick turn crew assigned.',
    },
    {
      id: 'FL-107', flightNumber: 'DL905', airline: 'Delta Air Lines', airlineCode: 'DL',
      direction: 'DEP', origin: 'SFO', destination: 'JFK',
      scheduledTime: '16:15', estimatedTime: '16:15', actualTime: null, blockMinutes: 75,
      aircraftType: 'B757-200', aircraftSize: 'narrow', terminal: 'A', gateId: 'G-A2',
      status: 'Scheduled', delayMinutes: 0, passengers: 192, baggageCount: 230, isInternational: false,
      notes: 'Transcontinental fuel load confirmed.',
    },
    {
      id: 'FL-108', flightNumber: 'UA55', airline: 'United Airlines', airlineCode: 'UA',
      direction: 'ARR', origin: 'DEN', destination: 'SFO',
      scheduledTime: '13:45', estimatedTime: '13:45', actualTime: '13:48', blockMinutes: 60,
      aircraftType: 'B737-900', aircraftSize: 'narrow', terminal: 'B', gateId: 'G-B3',
      status: 'Arrived', delayMinutes: 0, passengers: 176, baggageCount: 205, isInternational: false,
      notes: 'Baggage offload in progress at Bay B3.',
    },
    {
      id: 'FL-109', flightNumber: 'BA286', airline: 'British Airways', airlineCode: 'BA',
      direction: 'DEP', origin: 'SFO', destination: 'LHR',
      scheduledTime: '15:10', estimatedTime: '15:40', actualTime: null, blockMinutes: 105,
      aircraftType: 'A350-1000', aircraftSize: 'wide', terminal: 'C', gateId: 'G-C2',
      status: 'Delayed', delayMinutes: 30, passengers: 318, baggageCount: 412, isInternational: true,
      notes: 'Catering truck re-dispatch from North Commissary.',
    },
    {
      id: 'FL-110', flightNumber: 'LH455', airline: 'Lufthansa', airlineCode: 'LH',
      direction: 'DEP', origin: 'SFO', destination: 'FRA',
      scheduledTime: '14:55', estimatedTime: '14:55', actualTime: null, blockMinutes: 95,
      aircraftType: 'B747-8', aircraftSize: 'wide', terminal: 'C', gateId: 'G-C4',
      status: 'Boarding', delayMinutes: 0, passengers: 356, baggageCount: 448, isInternational: true,
      notes: 'Dual jetbridge boarding active.',
    },
    {
      id: 'FL-111', flightNumber: 'NH7', airline: 'All Nippon Airways', airlineCode: 'NH',
      direction: 'ARR', origin: 'HND', destination: 'SFO',
      scheduledTime: '13:55', estimatedTime: '14:00', actualTime: '14:01', blockMinutes: 85,
      aircraftType: 'B777-300ER', aircraftSize: 'wide', terminal: 'C', gateId: 'G-C1',
      status: 'Arrived', delayMinutes: 5, passengers: 268, baggageCount: 365, isInternational: true,
      notes: 'High volume transfer baggage to Terminal B.',
    },
    {
      id: 'FL-112', flightNumber: 'AF83', airline: 'Air France', airlineCode: 'AF',
      direction: 'ARR', origin: 'CDG', destination: 'SFO',
      scheduledTime: '15:45', estimatedTime: '16:10', actualTime: null, blockMinutes: 90,
      aircraftType: 'A350-900', aircraftSize: 'wide', terminal: 'C', gateId: 'G-C3',
      status: 'Delayed', delayMinutes: 25, passengers: 295, baggageCount: 378, isInternational: true,
      notes: 'Strong North Atlantic headwinds.',
    },
    {
      id: 'FL-113', flightNumber: 'AC738', airline: 'Air Canada', airlineCode: 'AC',
      direction: 'DEP', origin: 'SFO', destination: 'YYZ',
      scheduledTime: '14:30', estimatedTime: '14:30', actualTime: null, blockMinutes: 65,
      aircraftType: 'A320', aircraftSize: 'narrow', terminal: 'B', gateId: 'G-B1',
      status: 'Boarding', delayMinutes: 0, passengers: 148, baggageCount: 164, isInternational: true,
      notes: 'Final call in 10 minutes.',
    },
    {
      id: 'FL-114', flightNumber: 'UA901', airline: 'United Airlines', airlineCode: 'UA',
      direction: 'ARR', origin: 'LHR', destination: 'SFO',
      scheduledTime: '14:45', estimatedTime: '14:45', actualTime: null, blockMinutes: 85,
      aircraftType: 'B777-200ER', aircraftSize: 'wide', terminal: 'B', gateId: 'G-B2',
      status: 'Scheduled', delayMinutes: 0, passengers: 274, baggageCount: 340, isInternational: true,
      notes: 'Requires customs escort corridor.',
    },
    {
      id: 'FL-115', flightNumber: 'WN312', airline: 'Southwest Airlines', airlineCode: 'WN',
      direction: 'DEP', origin: 'SFO', destination: 'LAX',
      scheduledTime: '13:30', estimatedTime: '13:30', actualTime: '13:34', blockMinutes: 45,
      aircraftType: 'B737-700', aircraftSize: 'narrow', terminal: 'B', gateId: 'G-B5',
      status: 'Departed', delayMinutes: 0, passengers: 138, baggageCount: 120, isInternational: false,
      notes: 'Airborne on schedule.',
    },
    {
      id: 'FL-116', flightNumber: 'AS332', airline: 'Alaska Airlines', airlineCode: 'AS',
      direction: 'DEP', origin: 'SFO', destination: 'SAN',
      scheduledTime: '15:15', estimatedTime: '15:15', actualTime: null, blockMinutes: 55,
      aircraftType: 'E175', aircraftSize: 'regional', terminal: 'B', gateId: 'G-B5',
      status: 'Scheduled', delayMinutes: 0, passengers: 72, baggageCount: 79, isInternational: false,
      notes: 'Gate B5 ready after WN312 pushback.',
    },
    {
      id: 'FL-117', flightNumber: 'JL1', airline: 'Japan Airlines', airlineCode: 'JL',
      direction: 'DEP', origin: 'SFO', destination: 'HND',
      scheduledTime: '16:50', estimatedTime: '16:50', actualTime: null, blockMinutes: 90,
      aircraftType: 'B777-300ER', aircraftSize: 'wide', terminal: 'C', gateId: 'G-C1',
      status: 'Scheduled', delayMinutes: 0, passengers: 244, baggageCount: 332, isInternational: true,
      notes: 'Turnaround follows NH7 tow-off window.',
    },
    {
      id: 'FL-118', flightNumber: 'DL2210', airline: 'Delta Air Lines', airlineCode: 'DL',
      direction: 'ARR', origin: 'MSP', destination: 'SFO',
      scheduledTime: '15:20', estimatedTime: '15:55', actualTime: null, blockMinutes: 60,
      aircraftType: 'A319', aircraftSize: 'narrow', terminal: 'B', gateId: null,
      status: 'Hold', delayMinutes: 35, passengers: 126, baggageCount: 141, isInternational: false,
      notes: 'Unassigned gate — B4 offline for jetbridge actuator maintenance.',
    },
    {
      id: 'FL-119', flightNumber: 'AA772', airline: 'American Airlines', airlineCode: 'AA',
      direction: 'ARR', origin: 'PHX', destination: 'SFO',
      scheduledTime: '16:00', estimatedTime: '16:00', actualTime: null, blockMinutes: 55,
      aircraftType: 'A320', aircraftSize: 'narrow', terminal: 'A', gateId: 'G-A4',
      status: 'Scheduled', delayMinutes: 0, passengers: 149, baggageCount: 160, isInternational: false,
      notes: 'Planned turn following WN876.',
    },
    {
      id: 'FL-120', flightNumber: 'UA1418', airline: 'United Airlines', airlineCode: 'UA',
      direction: 'DEP', origin: 'SFO', destination: 'IAD',
      scheduledTime: '15:40', estimatedTime: '16:00', actualTime: null, blockMinutes: 70,
      aircraftType: 'B737 MAX 8', aircraftSize: 'narrow', terminal: 'B', gateId: 'G-B3',
      status: 'Delayed', delayMinutes: 20, passengers: 166, baggageCount: 185, isInternational: false,
      notes: 'Minor weather routing over Rockies.',
    },
    {
      id: 'FL-121', flightNumber: 'SQ31', airline: 'Singapore Airlines', airlineCode: 'SQ',
      direction: 'DEP', origin: 'SFO', destination: 'SIN',
      scheduledTime: '17:20', estimatedTime: '17:20', actualTime: null, blockMinutes: 100,
      aircraftType: 'A350-900ULR', aircraftSize: 'wide', terminal: 'C', gateId: 'G-C4',
      status: 'Scheduled', delayMinutes: 0, passengers: 161, baggageCount: 256, isInternational: true,
      notes: 'Ultra-long-range cargo & fuel trim check.',
    },
    {
      id: 'FL-122', flightNumber: 'HA11', airline: 'Hawaiian Airlines', airlineCode: 'HA',
      direction: 'ARR', origin: 'HNL', destination: 'SFO',
      scheduledTime: '16:25', estimatedTime: '16:25', actualTime: null, blockMinutes: 75,
      aircraftType: 'A330-200', aircraftSize: 'wide', terminal: 'B', gateId: 'G-B1',
      status: 'Scheduled', delayMinutes: 0, passengers: 262, baggageCount: 318, isInternational: false,
      notes: 'Inbound Pacific flight; domestic claim Carousel 4.',
    },
  ];

  return seed.map((f) => ({ ...f, flightDate: CURRENT_SIM_DATE, updatedAt: nowIso }));
}

function makeTurnaroundTasks(flights: Flight[]): TurnaroundTask[] {
  const templates = [
    { taskName: 'Deboarding & Bridge Connect', team: 'Gate Ops', offset: -55 },
    { taskName: 'Cabin Cleaning & Sanitization', team: 'Cabin Services', offset: -42 },
    { taskName: 'Catering Restock', team: 'Commissary', offset: -34 },
    { taskName: 'Refueling Complete', team: 'Fuel Ops', offset: -26 },
    { taskName: 'Baggage Load & Cargo Seal', team: 'Ramp Crew', offset: -18 },
    { taskName: 'Pushback Clearance & Walkaround', team: 'Flight Deck', offset: -6 },
  ];

  const targetFlights = flights.filter((f) =>
    ['FL-102', 'FL-103', 'FL-109', 'FL-110', 'FL-111', 'FL-113', 'FL-114', 'FL-120'].includes(f.id)
  );

  const nowMin = parseTimeToMinutes(CURRENT_SIM_TIME);
  const tasks: TurnaroundTask[] = [];

  for (const flight of targetFlights) {
    const baseMin = parseTimeToMinutes(flight.estimatedTime);
    templates.forEach((tpl, idx) => {
      const dueMin = baseMin + tpl.offset;
      const dueTime = formatMinutesToTime(dueMin);

      let status: TurnaroundTask['status'] = 'Pending';
      let completedAt: string | null = null;
      let updatedBy: string | null = null;

      if (flight.id === 'FL-102' || flight.id === 'FL-113') {
        // Boarding flights: first 4 done, 5th in progress
        if (idx <= 3) {
          status = 'Completed';
          completedAt = formatMinutesToTime(dueMin - 2);
          updatedBy = idx === 3 ? 'M. Alvarez' : 'R. Chen';
        } else if (idx === 4) {
          status = 'In Progress';
          updatedBy = 'D. Patel';
        }
      } else if (flight.id === 'FL-109') {
        // Delayed BA286: catering stalled, overdue items
        if (idx <= 1) {
          status = 'Completed';
          completedAt = formatMinutesToTime(dueMin - 1);
          updatedBy = 'S. Lindqvist';
        } else if (idx === 2) {
          status = 'In Progress';
          updatedBy = 'K. Brooks';
        }
      } else if (flight.id === 'FL-110') {
        if (idx <= 3) {
          status = 'Completed';
          completedAt = formatMinutesToTime(dueMin - 3);
          updatedBy = 'J. Sato';
        } else if (idx === 4) {
          status = 'In Progress';
          updatedBy = 'T. Morales';
        }
      } else if (flight.id === 'FL-103') {
        // AA184 delayed: overdue cleaning/catering to highlight overdue tracker
        if (idx === 0) {
          status = 'Completed';
          completedAt = formatMinutesToTime(dueMin + 4);
          updatedBy = 'A. Carter';
        } else if (idx === 1) {
          status = 'In Progress';
          updatedBy = 'N. Singh';
        }
      } else if (dueMin < nowMin - 15) {
        status = 'Completed';
        completedAt = dueTime;
        updatedBy = 'Ground Ops';
      }

      tasks.push({
        id: `TT-${flight.id}-${idx + 1}`,
        flightId: flight.id,
        taskName: tpl.taskName,
        team: tpl.team,
        dueOffsetMinutes: tpl.offset,
        dueTime,
        status,
        completedAt,
        updatedBy,
        sortOrder: idx,
      });
    });
  }

  return tasks;
}

function makeBaggageItems(): BaggageItem[] {
  return [
    {
      id: 'BG-01', tagNumber: '0016-884120', flightId: 'FL-102', passengerName: 'Elena Rostova', seatNumber: '4A',
      weightKg: 21.4, type: 'Priority', status: 'Loaded', carouselOrBay: 'Bay A2', exceptionReason: null,
      routingHistory: [
        { timestamp: '12:52', location: 'Terminal A Desk 14', event: 'Tag printed and accepted', actor: 'Agent K. Wu' },
        { timestamp: '13:04', location: 'EDS Scanner Line 2', event: 'Security screening cleared', actor: 'Auto-Sort' },
        { timestamp: '13:58', location: 'Gate A2 Belt', event: 'Loaded into ULD AKE-412', actor: 'Ramp D. Patel' },
      ],
    },
    {
      id: 'BG-02', tagNumber: '0016-884121', flightId: 'FL-102', passengerName: 'Marcus Vance', seatNumber: '19C',
      weightKg: 18.0, type: 'Standard', status: 'Loaded', carouselOrBay: 'Bay A2', exceptionReason: null,
      routingHistory: [
        { timestamp: '13:01', location: 'Terminal A Kiosk 08', event: 'Bag drop scanned', actor: 'Auto-Drop' },
        { timestamp: '13:15', location: 'EDS Scanner Line 1', event: 'Cleared for airside transfer', actor: 'Auto-Sort' },
        { timestamp: '14:03', location: 'Gate A2 Belt', event: 'Loaded aft hold', actor: 'Ramp D. Patel' },
      ],
    },
    {
      id: 'BG-03', tagNumber: '0001-552904', flightId: 'FL-103', passengerName: 'Priya Nair', seatNumber: '12F',
      weightKg: 24.8, type: 'Standard', status: 'Exception', carouselOrBay: 'Hold Area A',
      exceptionReason: 'Barcode damaged; requires manual re-tag prior to DFW load.',
      routingHistory: [
        { timestamp: '13:20', location: 'Terminal A Desk 04', event: 'Accepted at check-in', actor: 'Agent T. Gomez' },
        { timestamp: '13:34', location: 'Diverter A-07', event: 'Optical read failed — routed to manual station', actor: 'Auto-Sort' },
        { timestamp: '13:52', location: 'Hold Area A', event: 'Flagged as exception awaiting re-tag', actor: 'BHS Lead J. Park' },
      ],
    },
    {
      id: 'BG-04', tagNumber: '0125-770341', flightId: 'FL-109', passengerName: 'Arthur Pendelton', seatNumber: '2K',
      weightKg: 27.6, type: 'Priority', status: 'Screened', carouselOrBay: 'Bay C2', exceptionReason: null,
      routingHistory: [
        { timestamp: '13:18', location: 'Terminal C Club Desk', event: 'Club World priority accepted', actor: 'Agent L. Brown' },
        { timestamp: '13:35', location: 'Intl Screening C-1', event: 'TSA cleared', actor: 'Auto-Sort' },
      ],
    },
    {
      id: 'BG-05', tagNumber: '0125-770342', flightId: 'FL-109', passengerName: 'Hannah Meyer', seatNumber: '31D',
      weightKg: 29.5, type: 'Oversized', status: 'Exception', carouselOrBay: 'OOG Pier C',
      exceptionReason: 'Ski case exceeds automated conveyor height; manual tug scheduled.',
      routingHistory: [
        { timestamp: '13:12', location: 'Terminal C OOG Counter', event: 'Oversized item checked', actor: 'Agent L. Brown' },
        { timestamp: '13:49', location: 'OOG Pier C', event: 'Held for flatbed cart pickup', actor: 'Ramp H. Diaz' },
      ],
    },
    {
      id: 'BG-06', tagNumber: '0220-410887', flightId: 'FL-110', passengerName: 'Stefan Keller', seatNumber: '6A',
      weightKg: 22.1, type: 'Priority', status: 'Loaded', carouselOrBay: 'Bay C4', exceptionReason: null,
      routingHistory: [
        { timestamp: '12:40', location: 'Terminal C First Desk', event: 'Accepted', actor: 'Agent M. Fischer' },
        { timestamp: '12:55', location: 'Intl Screening C-3', event: 'Cleared', actor: 'Auto-Sort' },
        { timestamp: '14:01', location: 'Gate C4 Nose Hold', event: 'Loaded ULD PMC-884', actor: 'Ramp T. Morales' },
      ],
    },
    {
      id: 'BG-07', tagNumber: '0205-918223', flightId: 'FL-111', passengerName: 'Kenji Takahashi', seatNumber: '10C',
      weightKg: 20.2, type: 'Transfer', status: 'In Transit', carouselOrBay: 'Transfer Belt B', exceptionReason: null,
      routingHistory: [
        { timestamp: '14:05', location: 'Gate C1 Ramp', event: 'Offloaded from NH7', actor: 'Ramp S. Okafor' },
        { timestamp: '14:16', location: 'CBP Transfer Chute', event: 'Cleared customs re-check toward Terminal B', actor: 'Auto-Sort' },
      ],
    },
    {
      id: 'BG-08', tagNumber: '0205-918224', flightId: 'FL-111', passengerName: 'Yuki Sato', seatNumber: '22E',
      weightKg: 19.7, type: 'Transfer', status: 'Mishandled', carouselOrBay: 'Exception Desk C',
      exceptionReason: 'Misrouted to domestic Carousel 2 instead of transfer belt for UA1418.',
      routingHistory: [
        { timestamp: '14:06', location: 'Gate C1 Ramp', event: 'Offloaded from NH7', actor: 'Ramp S. Okafor' },
        { timestamp: '14:13', location: 'Diverter C-02', event: 'Incorrect chute assignment detected', actor: 'BHS Audit' },
        { timestamp: '14:18', location: 'Exception Desk C', event: 'Interception requested for manual transfer', actor: 'Ops R. Hayes' },
      ],
    },
    {
      id: 'BG-09', tagNumber: '0014-662019', flightId: 'FL-113', passengerName: 'Claire Tremblay', seatNumber: '14B',
      weightKg: 16.5, type: 'Standard', status: 'Loaded', carouselOrBay: 'Bay B1', exceptionReason: null,
      routingHistory: [
        { timestamp: '13:02', location: 'Terminal B Desk 22', event: 'Accepted', actor: 'Agent C. Nguyen' },
        { timestamp: '13:19', location: 'EDS Scanner B-2', event: 'Cleared', actor: 'Auto-Sort' },
        { timestamp: '14:02', location: 'Gate B1', event: 'Loaded into bin 2', actor: 'Ramp E. Ortiz' },
      ],
    },
    {
      id: 'BG-10', tagNumber: '0006-304118', flightId: 'FL-101', passengerName: 'David O’Connor', seatNumber: '8F',
      weightKg: 15.8, type: 'Standard', status: 'Claim', carouselOrBay: 'Carousel 3', exceptionReason: null,
      routingHistory: [
        { timestamp: '13:15', location: 'Gate A1 Ramp', event: 'Offloaded from DL412', actor: 'Ramp M. Hall' },
        { timestamp: '13:29', location: 'Carousel 3', event: 'Delivered to passenger claim', actor: 'Auto-Sort' },
      ],
    },
    {
      id: 'BG-11', tagNumber: '0016-884122', flightId: 'FL-120', passengerName: 'Sophia Lind', seatNumber: '7D',
      weightKg: 23.0, type: 'Priority', status: 'Checked In', carouselOrBay: 'Terminal B Sort', exceptionReason: null,
      routingHistory: [
        { timestamp: '14:08', location: 'Terminal B Desk 09', event: 'Checked in for IAD departure', actor: 'Agent B. Kim' },
      ],
    },
    {
      id: 'BG-12', tagNumber: '0526-440192', flightId: 'FL-106', passengerName: 'Noah Alvarez', seatNumber: '16A',
      weightKg: 14.3, type: 'Standard', status: 'In Transit', carouselOrBay: 'Inbound LAS', exceptionReason: null,
      routingHistory: [
        { timestamp: '13:05', location: 'LAS Gate C11', event: 'Loaded onto WN876', actor: 'LAS Station' },
      ],
    },
    {
      id: 'BG-13', tagNumber: '0279-893011', flightId: 'FL-105', passengerName: 'Amelia Grant', seatNumber: '11A',
      weightKg: 17.9, type: 'Standard', status: 'Screened', carouselOrBay: 'Bay A1', exceptionReason: null,
      routingHistory: [
        { timestamp: '13:45', location: 'Terminal A Desk 12', event: 'Accepted', actor: 'Agent K. Wu' },
        { timestamp: '13:58', location: 'EDS Scanner A-3', event: 'Cleared security screening', actor: 'Auto-Sort' },
      ],
    },
    {
      id: 'BG-14', tagNumber: '0016-884209', flightId: 'FL-114', passengerName: 'Liam Gallagher', seatNumber: '5C',
      weightKg: 25.1, type: 'Transfer', status: 'In Transit', carouselOrBay: 'Intl Carousel 7', exceptionReason: null,
      routingHistory: [
        { timestamp: '09:10', location: 'LHR Terminal 2', event: 'Departed London Heathrow', actor: 'LHR Station' },
      ],
    },
  ];
}

function makeManifests(flights: Flight[], nowIso: string): PassengerManifest[] {
  const samplePassengers = [
    { name: 'Elena Rostova', seat: '4A', tier: 'Diamond', status: 'Boarded' as const },
    { name: 'Marcus Vance', seat: '19C', tier: 'Gold', status: 'Checked In' as const },
    { name: 'Priya Nair', seat: '12F', tier: 'Platinum', status: 'Connecting' as const, connectionFlight: 'AA772' },
    { name: 'Arthur Pendelton', seat: '2K', tier: 'First', status: 'Checked In' as const },
    { name: 'Kenji Takahashi', seat: '10C', tier: 'Star Gold', status: 'Connecting' as const, connectionFlight: 'UA1418' },
    { name: 'Claire Tremblay', seat: '14B', tier: 'Standard', status: 'Boarded' as const },
  ];

  return flights.map((flight, i) => {
    const boarded =
      flight.status === 'Boarding'
        ? Math.round(flight.passengers * 0.68)
        : flight.status === 'Departed' || flight.status === 'Arrived'
        ? flight.passengers
        : Math.round(flight.passengers * 0.08);
    const checkedIn = Math.min(flight.passengers, Math.max(boarded, Math.round(flight.passengers * 0.94)));
    return {
      flightId: flight.id,
      totalBooked: flight.passengers,
      checkedIn,
      boarded,
      standby: (i % 4) + 1,
      wheelchairAssist: (i % 3) + 1,
      vipCount: flight.isInternational ? 6 + (i % 5) : 2 + (i % 3),
      connectingCount: flight.isInternational ? 48 + (i % 25) : 18 + (i % 14),
      manifestClosed: flight.status === 'Departed' || flight.status === 'Arrived',
      updatedAt: nowIso,
      notablePassengers: samplePassengers.slice(i % 2, (i % 2) + 4),
    };
  });
}

function makeWeather(nowIso: string): RunwayWeather {
  return {
    arrivalRunways: '28R / 28L',
    departureRunways: '01L / 01R',
    wind: '290° at 14 kt, gusts 21 kt',
    visibilityKm: 16,
    ceilingFt: 3200,
    condition: 'VFR',
    gdpStatus: 'Advisory',
    gdpDelayMinutes: 15,
    notes: 'Marine layer expected after 16:30 UTC; spacing increased on 28R arrivals.',
    updatedAt: nowIso,
  };
}

function makeConnections(): ConnectionLink[] {
  return [
    {
      id: 'CN-01',
      inboundFlightId: 'FL-114', // UA901 LHR->SFO 14:45
      outboundFlightId: 'FL-116', // AS332 SFO->SAN 15:15 (30m available -> Critical!)
      passengerCount: 19,
      bagCount: 24,
      minConnectMinutes: 55,
      priorityLabel: 'High',
      resolvedAction: 'None',
      notes: 'International CBP transfer from Terminal B to B5.',
    },
    {
      id: 'CN-02',
      inboundFlightId: 'FL-104', // AS519 SEA->SFO 14:15
      outboundFlightId: 'FL-102', // UA208 SFO->ORD 14:35 (20m available -> Critical!)
      passengerCount: 11,
      bagCount: 14,
      minConnectMinutes: 40,
      priorityLabel: 'High',
      resolvedAction: 'None',
      notes: 'Short domestic turn within Terminal A.',
    },
    {
      id: 'CN-03',
      inboundFlightId: 'FL-106', // WN876 LAS->SFO 14:40
      outboundFlightId: 'FL-105', // B6124 SFO->BOS 15:30 (50m available -> Tight!)
      passengerCount: 14,
      bagCount: 16,
      minConnectMinutes: 45,
      priorityLabel: 'Medium',
      resolvedAction: 'None',
      notes: 'Same terminal transfer A4 → A1.',
    },
    {
      id: 'CN-04',
      inboundFlightId: 'FL-111', // NH7 HND->SFO 14:00
      outboundFlightId: 'FL-120', // UA1418 SFO->IAD 16:00 (120m -> Safe)
      passengerCount: 28,
      bagCount: 39,
      minConnectMinutes: 60,
      priorityLabel: 'Standard',
      resolvedAction: 'None',
      notes: 'Star Alliance transfer group; watch bag BG-08 intercept.',
    },
    {
      id: 'CN-05',
      inboundFlightId: 'FL-112', // AF83 CDG->SFO 16:10 delayed
      outboundFlightId: 'FL-121', // SQ31 SFO->SIN 17:20 (70m -> Tight!)
      passengerCount: 8,
      bagCount: 11,
      minConnectMinutes: 65,
      priorityLabel: 'Medium',
      resolvedAction: 'None',
      notes: 'Wide-body international transfer inside Terminal C.',
    },
    {
      id: 'CN-06',
      inboundFlightId: 'FL-118', // DL2210 MSP->SFO 15:55 unassigned
      outboundFlightId: 'FL-107', // DL905 SFO->JFK 16:15 (20m -> Missed/Critical!)
      passengerCount: 16,
      bagCount: 19,
      minConnectMinutes: 45,
      priorityLabel: 'High',
      resolvedAction: 'None',
      notes: 'Inbound DL2210 lacks gate assignment; direct impact on JFK departure.',
    },
  ];
}

function makeEquipment(): GroundEquipment[] {
  return [
    { id: 'EQ-01', assetCode: 'TUG-A1', type: 'Pushback Tug', status: 'Assigned', assignedFlightId: 'FL-102', terminal: 'A' },
    { id: 'EQ-02', assetCode: 'TUG-A2', type: 'Pushback Tug', status: 'Available', assignedFlightId: null, terminal: 'A' },
    { id: 'EQ-03', assetCode: 'TUG-C1', type: 'Pushback Tug', status: 'Assigned', assignedFlightId: 'FL-110', terminal: 'C' },
    { id: 'EQ-04', assetCode: 'TUG-C2', type: 'Pushback Tug', status: 'Assigned', assignedFlightId: 'FL-109', terminal: 'C' },
    { id: 'EQ-05', assetCode: 'FUEL-01', type: 'Fuel Tanker', status: 'Assigned', assignedFlightId: 'FL-110', terminal: 'C' },
    { id: 'EQ-06', assetCode: 'FUEL-02', type: 'Fuel Tanker', status: 'Available', assignedFlightId: null, terminal: 'B' },
    { id: 'EQ-07', assetCode: 'FUEL-03', type: 'Fuel Tanker', status: 'Available', assignedFlightId: null, terminal: 'A' },
    { id: 'EQ-08', assetCode: 'CAT-01', type: 'Catering Truck', status: 'Assigned', assignedFlightId: 'FL-109', terminal: 'C' },
    { id: 'EQ-09', assetCode: 'CAT-02', type: 'Catering Truck', status: 'Maintenance', assignedFlightId: null, terminal: 'B' },
    { id: 'EQ-10', assetCode: 'CAT-03', type: 'Catering Truck', status: 'Available', assignedFlightId: null, terminal: 'A' },
    { id: 'EQ-11', assetCode: 'BELT-01', type: 'Belt Loader', status: 'Assigned', assignedFlightId: 'FL-113', terminal: 'B' },
    { id: 'EQ-12', assetCode: 'BELT-02', type: 'Belt Loader', status: 'Assigned', assignedFlightId: 'FL-103', terminal: 'A' },
    { id: 'EQ-13', assetCode: 'DEICE-01', type: 'De-Icing Rig', status: 'Available', assignedFlightId: null, terminal: 'C' },
  ];
}

function makeCrewShifts(): CrewShift[] {
  return [
    { id: 'CS-01', team: 'Gate Ops', lead: 'M. Alvarez', headcount: 14, shiftWindow: '12:00–20:00 UTC', terminal: 'A' },
    { id: 'CS-02', team: 'Cabin Services', lead: 'N. Singh', headcount: 18, shiftWindow: '12:00–20:00 UTC', terminal: 'A' },
    { id: 'CS-03', team: 'Commissary', lead: 'K. Brooks', headcount: 12, shiftWindow: '11:00–19:00 UTC', terminal: 'C' },
    { id: 'CS-04', team: 'Fuel Ops', lead: 'R. Chen', headcount: 8, shiftWindow: '12:00–20:00 UTC', terminal: 'B' },
    { id: 'CS-05', team: 'Ramp Crew', lead: 'D. Patel', headcount: 24, shiftWindow: '12:00–20:00 UTC', terminal: 'B' },
    { id: 'CS-06', team: 'Flight Deck', lead: 'Capt. J. Sato', headcount: 6, shiftWindow: '13:00–21:00 UTC', terminal: 'C' },
  ];
}

function makeIncidents(nowIso: string): Incident[] {
  return [
    {
      id: 'INC-01',
      title: 'Jetbridge actuator fault at Gate B4',
      category: 'Terminal',
      severity: 'High',
      location: 'Terminal B · Gate B4',
      linkedGateId: 'G-B4',
      linkedTerminal: 'B',
      status: 'Open',
      description:
        'Hydraulic leveling actuator tripped fault code during inspection. Gate closed pending replacement valve; DL2210 held unassigned.',
      simTime: '13:40',
      reportedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'INC-02',
      title: 'Optical diverter read degradation (Chute C-02)',
      category: 'Baggage System',
      severity: 'Medium',
      location: 'Terminal C · BHS Lower Level',
      linkedTerminal: 'C',
      status: 'Monitoring',
      description:
        'Intermittent tag scanner misses on transfer chute C-02 causing manual re-check routing. Maintenance team calibrating sensor array.',
      simTime: '14:12',
      reportedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'INC-03',
      title: 'Coastal marine layer watch — 28R spacing',
      category: 'Weather',
      severity: 'Medium',
      location: 'Runway 28R Approach',
      status: 'Monitoring',
      description:
        'Stratus deck building west of Golden Gate; anticipate possible shift from VFR to MVFR/IFR around 16:30 UTC with 15-minute GDP advisory.',
      simTime: '14:05',
      reportedAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createSeedState(): AirportState {
  const nowIso = new Date().toISOString();
  const gates = makeGates();
  const flights = makeFlights(nowIso);
  const turnaroundTasks = makeTurnaroundTasks(flights);
  const baggageItems = makeBaggageItems();
  const manifests = makeManifests(flights, nowIso);

  return {
    meta: {
      airportCode: 'SFO',
      airportName: 'San Francisco International Operations',
      currentSimDate: CURRENT_SIM_DATE,
      currentSimTime: CURRENT_SIM_TIME,
      lastResetAt: nowIso,
      revision: 1,
    },
    gates,
    flights,
    turnaroundTasks,
    baggageItems,
    manifests,
    proposals: [],
    weather: makeWeather(nowIso),
    connections: makeConnections(),
    equipment: makeEquipment(),
    crewShifts: makeCrewShifts(),
    incidents: makeIncidents(nowIso),
    auditLog: [
      {
        id: 'AUD-INIT',
        timestamp: nowIso,
        simTime: CURRENT_SIM_TIME,
        actorRole: 'supervisor',
        category: 'system',
        action: 'Seed initialized',
        summary: 'Loaded SFO baseline schedule (22 flights, 14 gates, 6 connection banks, 13 GSE units, 3 incidents).',
        reversible: false,
        undone: false,
        undoSnapshot: null,
      },
    ],
  };
}
