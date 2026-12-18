import { useEffect, useState } from 'react';
import { IAPIClients } from '../api';
import { ISavedUpload } from '../api/APIClients/upload/interfaces/IUploadAPIClient';
import { MicroCoachDataStatus } from '../lib/MicroCoachModels';

interface SavedUploadState {
  // The session the answer is for: one for another session is still loading.
  sessionId: string | null;
  status: MicroCoachDataStatus;
  upload: ISavedUpload | null;
}

const IDLE_STATE: SavedUploadState = {
  sessionId: null,
  status: MicroCoachDataStatus.IDLE,
  upload: null,
};

/** A session's latest MIU 2 file pair. `sessionId` null: nothing to look up. */
export default function useSavedUpload(
  apiClients: IAPIClients,
  sessionId: string | null,
): Omit<SavedUploadState, 'sessionId'> {
  const [state, setState] = useState<SavedUploadState>(IDLE_STATE);

  useEffect(() => {
    if (!sessionId) return undefined;
    let isCurrent = true;
    setState({ sessionId, status: MicroCoachDataStatus.LOADING, upload: null });
    apiClients.upload
      .getLatestReassessUpload(sessionId)
      .then((upload) => {
        if (isCurrent) setState({ sessionId, status: MicroCoachDataStatus.READY, upload });
      })
      .catch((error) => {
        console.error('Could not load the submitted MIU 2 files', error);
        if (isCurrent) {
          setState({ sessionId, status: MicroCoachDataStatus.ERROR, upload: null });
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [apiClients, sessionId]);

  if (!sessionId) return IDLE_STATE;
  if (state.sessionId !== sessionId) {
    return { status: MicroCoachDataStatus.LOADING, upload: null };
  }
  return state;
}
