import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '@mui/material/styles';
import Box from '@mui/material/Box';
import MenuItem from '@mui/material/MenuItem';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CancelIcon from '@mui/icons-material/Cancel';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { useSelectionPath } from '../hooks/useEffectiveSelection';
import { SkeletonPill } from '../components/skeletons/SkeletonParts';
import ContentRow from '../components/ContentRow';
import {
  IUploadFile,
  SLOT_EXTENSION,
  UploadSlot,
  UploadStepProps,
  isFileReady,
} from '../lib/UploadModels';
import { formatWeekRange, schoolWeeks } from '../lib/weeks';
import { PromptIconTile } from '../lib/styledcomponents/ActivityDetailStyledComponents';
import { SignUpCta } from '../lib/styledcomponents/SignUpStyledComponents';
import {
  Dropzone,
  DropzoneRow,
  FormatHint,
  GhostAction,
  RemoveFileButton,
  SetupField,
  SetupRow,
  SetupSelect,
  UploadCard,
  UploadLayout,
  UploadPill,
  UploadedFileMain,
  UploadedFileRow,
  continueTooltipSx,
} from '../lib/styledcomponents/UploadStyledComponents';
import { useI18nReady } from '../hooks/readiness';
import { ScreenSize } from '../lib/MicroCoachModels';

// The file area keeps the dropzone's height once a file is in, so the cards
// do not jump between states (Figma: 308).
const FILE_AREA_HEIGHT = 308;

const ACCEPT: Record<UploadSlot, string> = {
  exemplar:
    '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  responses:
    '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

interface FileSlotCardProps {
  slot: UploadSlot;
  title: string;
  note: string;
  format: string;
  upload: IUploadFile | null;
  onPick: (file: File) => void;
  onClear: () => void;
}

/**
 * One MIU file: a dropzone while empty, then the picked file as a Completed or
 * Error row. The whole card takes a drop, so a file can be replaced by
 * dragging a new one over it as well as through the button.
 */
function FileSlotCard({
  slot,
  title,
  note,
  format,
  upload,
  onPick,
  onClear,
}: FileSlotCardProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = React.useState(false);
  const errorText =
    upload?.error === 'SIZE'
      ? t('upload.errorSize')
      : t('upload.errorFormat', { extension: SLOT_EXTENSION[slot] });

  const browse = () => inputRef.current?.click();
  const takeFirst = (files: FileList | null) => {
    const file = files?.[0];
    if (file) onPick(file);
  };

  const pickButton = (
    <UploadPill disableElevation onClick={browse}>
      {t(isFileReady(upload) ? 'upload.replaceFile' : 'upload.uploadFile')}
    </UploadPill>
  );

  return (
    <UploadCard
      // Side by side the row stretches both cards to the taller one; pinning
      // the body to the bottom lines both up when one title wraps (QA #2979).
      style={{ justifyContent: 'space-between' }}
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragOver(false);
        takeFirst(event.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT[slot]}
        hidden
        onChange={(event) => {
          const input = event.currentTarget;
          takeFirst(input.files);
          // Cleared so picking the same file again still fires onChange.
          input.value = '';
        }}
      />
      <Typography
        variant="smallTitle"
        sx={{ color: 'designSystem.surface.darkBlue' }}
      >
        {title}
        <Box
          component="span"
          sx={{ fontWeight: 300, ml: `${theme.sizing.space1}px` }}
        >
          {note}
        </Box>
      </Typography>

      {upload ? (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            alignItems: 'center',
            minHeight: FILE_AREA_HEIGHT,
          }}
        >
          <UploadedFileRow isError={!!upload.error}>
            <UploadedFileMain>
              {/* A long name truncates so the status and X stay in the row. */}
              <Typography
                variant="statusLabel"
                noWrap
                title={upload.name}
                sx={{ color: 'designSystem.background.navyBlue' }}
              >
                {upload.name}
              </Typography>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: `${theme.sizing.space1}px`,
                  flexShrink: 0,
                }}
              >
                {upload.error ? (
                  <ErrorIcon
                    fontSize="small"
                    sx={{ color: 'designSystem.status.errorStroke' }}
                  />
                ) : (
                  <CheckCircleIcon
                    fontSize="small"
                    sx={{ color: 'designSystem.status.success' }}
                  />
                )}
                <Typography
                  variant="xsLabel"
                  sx={{ color: 'designSystem.foreground.selectedNavy' }}
                >
                  {t(upload.error ? 'upload.error' : 'upload.completed')}
                </Typography>
                <RemoveFileButton
                  aria-label={t('upload.removeFile', { name: upload.name })}
                  onClick={onClear}
                >
                  <CancelIcon fontSize="small" />
                </RemoveFileButton>
              </Box>
            </UploadedFileMain>
            {upload.error && (
              <Typography
                variant="xsLabel"
                role="alert"
                sx={{ color: 'designSystem.status.errorStroke' }}
              >
                {errorText}
              </Typography>
            )}
          </UploadedFileRow>
          {pickButton}
        </Box>
      ) : (
        <Dropzone isDragOver={isDragOver}>
          <PromptIconTile>
            <UploadFileIcon />
          </PromptIconTile>
          <Typography
            variant="mediumLabel"
            sx={{ color: 'designSystem.surface.atlanticNavy' }}
          >
            {t('upload.dropHint')}
          </Typography>
          <FormatHint>{format}</FormatHint>
          {pickButton}
        </Dropzone>
      )}
    </UploadCard>
  );
}

/**
 * MIU upload, step 1 and 2 on one screen (Figma Upload1-3): class and week,
 * pre-filled from the dashboard, then the exemplar and responses files.
 * Nothing leaves the browser until "Submit files for analysis" on the review.
 */
export default function UploadMiu({
  screenSize,
  basePath,
  upload,
  actions,
  classrooms,
  areClassesLoading,
}: UploadStepProps) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const navigate = useNavigate();
  const toFlow = useSelectionPath();
  const isI18nReady = useI18nReady();
  const isLarge = screenSize === ScreenSize.LARGE;

  const { classId } = upload;
  const hasClass = classrooms.some((classroom) => classroom.id === classId);
  const bothReady = isFileReady(upload.exemplar) && isFileReady(upload.responses);
  const canContinue = hasClass && !!upload.weekStart && bothReady;
  const blockedReason = hasClass
    ? t('upload.bothToContinue')
    : t('upload.selectClassToContinue');

  if (!isI18nReady) return null;

  return (
    <UploadLayout>
      <ContentRow
        narrow
        screenSize={screenSize}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: `${theme.sizing.space7}px`,
          pt: `${isLarge ? theme.sizing.space12 : theme.sizing.space8}px`,
          pb: `${theme.sizing.space12}px`,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: `${theme.sizing.space11}px`,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: `${isLarge ? theme.sizing.space8 : theme.sizing.space5}px`,
            }}
          >
            <Typography
              variant="appTitle"
              sx={{ color: 'designSystem.surface.atlanticNavy' }}
            >
              {t('upload.setupTitle')}
            </Typography>
            <UploadCard>
              <SetupRow screenSize={screenSize}>
                <SetupField>
                  <Typography
                    variant="smallTitle"
                    component="label"
                    htmlFor="upload-class"
                    sx={{ color: 'designSystem.surface.darkBlue' }}
                  >
                    {t('upload.class')}
                  </Typography>
                  {/* While the class list loads, its shape rather than "No classes yet". */}
                  {areClassesLoading ? (
                    <Box role="status" aria-busy aria-label={t('upload.class')}>
                      <SkeletonPill width="100%" height={42} radius={9} />
                    </Box>
                  ) : (
                  <SetupSelect
                    id="upload-class"
                    isEmpty={!hasClass}
                    value={hasClass ? classId : ''}
                    displayEmpty
                    disabled={classrooms.length === 0}
                    onChange={(event) => actions.setClass(event.target.value)}
                    renderValue={(value) =>
                      classrooms.find((c) => c.id === value)?.name ??
                      t(
                        classrooms.length === 0
                          ? 'upload.noClasses'
                          : 'upload.classPlaceholder',
                      )
                    }
                  >
                    {classrooms.map((classroom) => (
                      <MenuItem key={classroom.id} value={classroom.id}>
                        {classroom.name}
                      </MenuItem>
                    ))}
                  </SetupSelect>
                  )}
                </SetupField>
                <SetupField>
                  <Typography
                    variant="smallTitle"
                    component="label"
                    htmlFor="upload-week"
                    sx={{ color: 'designSystem.surface.darkBlue' }}
                  >
                    {t('upload.week')}
                  </Typography>
                  <SetupSelect
                    id="upload-week"
                    isEmpty={!upload.weekStart}
                    value={upload.weekStart}
                    displayEmpty
                    onChange={(event) => actions.setWeek(event.target.value)}
                    // Date ranges only: pilot weeks don't match schools' own
                    // week numbers (QA #2977).
                    renderValue={(value) =>
                      value
                        ? formatWeekRange(value, i18n.language)
                        : t('upload.weekPlaceholder')
                    }
                  >
                    {schoolWeeks().map((week) => (
                      <MenuItem key={week} value={week}>
                        {formatWeekRange(week, i18n.language)}
                      </MenuItem>
                    ))}
                  </SetupSelect>
                </SetupField>
              </SetupRow>
            </UploadCard>
          </Box>

          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: `${theme.sizing.space5}px`,
            }}
          >
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: `${theme.sizing.space0}px` }}>
              <Typography
                variant="appTitle"
                sx={{ color: 'designSystem.surface.atlanticNavy' }}
              >
                {t('upload.uploadTitle')}
              </Typography>
              <Typography
                variant="uploadLabel"
                sx={{ color: 'designSystem.background.navyBlue' }}
              >
                {t('upload.uploadSubtitle')}
              </Typography>
            </Box>
            <DropzoneRow screenSize={screenSize}>
              <FileSlotCard
                slot="exemplar"
                title={t('upload.exemplar')}
                note={t('upload.exemplarNote')}
                format={t('upload.formatDocx')}
                upload={upload.exemplar}
                onPick={(file) => actions.pickFile('exemplar', file)}
                onClear={() => actions.clearFile('exemplar')}
              />
              <FileSlotCard
                slot="responses"
                title={t('upload.responses')}
                note={t('upload.responsesNote')}
                format={t('upload.formatXlsx')}
                upload={upload.responses}
                onPick={(file) => actions.pickFile('responses', file)}
                onClear={() => actions.clearFile('responses')}
              />
            </DropzoneRow>
          </Box>
        </Box>

        <Box
          sx={{
            display: 'flex',
            flexDirection: isLarge ? 'row' : 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: `${theme.sizing.space3}px`,
          }}
        >
          <GhostAction
            disableElevation
            startIcon={<ArrowBackIcon fontSize="small" />}
            onClick={() => navigate('/dashboard')}
          >
            {t('upload.backHome')}
          </GhostAction>
          {/* A disabled button fires no hover, so the tooltip sits on a span. */}
          <Tooltip
            title={canContinue ? '' : blockedReason}
            placement="top"
            arrow
            slotProps={continueTooltipSx}
          >
            <span>
              <SignUpCta
                disableElevation
                disabled={!canContinue}
                onClick={() => navigate(toFlow(`${basePath}/review`))}
              >
                {t('upload.continue')}
              </SignUpCta>
            </span>
          </Tooltip>
        </Box>
      </ContentRow>
    </UploadLayout>
  );
}
