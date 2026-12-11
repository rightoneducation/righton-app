import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IAPIClients } from '../api';
import { IMicroCoachClassroom } from '../api/Models/IMicroCoachClassroom';
import { loadKeys, MicroCoachDataStatus } from '../lib/MicroCoachModels';
import { classroomList, selectedClassId } from '../lib/selectors';
import { readSelectionParams, setSelectionParams } from '../lib/selectionParams';
import { useClassroomsLoader } from './loaders';
import { useEffectiveSelection } from './useEffectiveSelection';
import {
  useMicroCoachDataDispatch,
  useMicroCoachDataState,
} from './context/useMicroCoachDataContext';

export interface UseClassroomsResult {
  classrooms: IMicroCoachClassroom[];
  selectedClassroomId: string | null;
  selectedClassroom: IMicroCoachClassroom | null;
  // Selects the class and, with it, its latest session.
  selectClassroom: (classroomId: string) => void;
  status: MicroCoachDataStatus;
  error: Error | null;
}

export function useClassrooms(
  apiClients: IAPIClients,
  userId: string | null,
): UseClassroomsResult {
  useClassroomsLoader(apiClients, userId);
  const { classrooms, loads } = useMicroCoachDataState();
  const selection = useEffectiveSelection();
  const dispatch = useMicroCoachDataDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlHasClass = readSelectionParams(searchParams) !== null;

  /*
   * A URL that names a class wins over the store (useEffectiveSelection), and
   * the stepper's Assess link opens /dashboard?class=… — so a store-only
   * SELECT left the click with no effect there. With a class in the URL the
   * pick goes into the URL, which useSelectionUrlSync copies to the store;
   * replacing the entry keeps Back on the flow page it came from.
   */
  const selectClassroom = useCallback(
    (classroomId: string) => {
      if (urlHasClass) {
        setSearchParams(
          (params) =>
            setSelectionParams(params, { classId: classroomId, sessionId: null }),
          { replace: true, preventScrollReset: true },
        );
        return;
      }
      dispatch({ type: 'SELECT', classId: classroomId, sessionId: null });
    },
    [dispatch, setSearchParams, urlHasClass],
  );

  const load = userId ? loads[loadKeys.classrooms(userId)] : undefined;
  let status = MicroCoachDataStatus.IDLE;
  if (userId) status = load?.status ?? MicroCoachDataStatus.LOADING;
  const error = load?.error ?? null;

  return useMemo(() => {
    const list = classroomList({ classrooms });
    const selectedId = selectedClassId({ classrooms, selection });
    return {
      classrooms: list,
      selectedClassroomId: selectedId,
      selectedClassroom: selectedId ? classrooms[selectedId] : null,
      selectClassroom,
      status,
      error,
    };
  }, [classrooms, error, selectClassroom, selection, status]);
}
