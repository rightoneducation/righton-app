import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { styled, useTheme } from '@mui/material/styles';
import Box from '@mui/material/Box';
import Button, { ButtonProps } from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowOutwardIcon from '@mui/icons-material/ArrowOutward';
import ContentRow from '../components/ContentRow';
import LandingSkeleton from '../components/LandingSkeleton';
import ImageWithSkeleton from '../components/ImageWithSkeleton';
import { ScreenSize, UserStatusType } from '../lib/MicroCoachModels';
import {
  StepPanel,
  StepGrid,
  StepColumn,
  StepCard,
  StepCardText,
  heroAspectRatio,
  noScreenSize,
  ScreenSizeProps,
} from '../lib/styledcomponents/LandingStyledComponents';
import { YouTubeVideo } from '../lib/styledcomponents/YouTubeStyledComponents';
import { useAllReady, useI18nReady } from '../hooks/readiness';
import { useMicroCoachDataState } from '../hooks/context/useMicroCoachDataContext';
import heroClassroom from '../images/heroClassroom.jpg';
import landingPagePattern from '../images/landingPagePattern.svg';
import landingPagePatternDetail from '../images/landingPagePatternDetail.svg';
import stepCard1 from '../images/landingPageStepCard1.png';
import stepCard2 from '../images/landingPageStepCard2.png';
import stepCard3 from '../images/landingPageStepCard3.png';

const WALKTHROUGH_VIDEO_ID = 'Uk5lgnMsxgM';

const HeaderPattern = styled('img', {
  shouldForwardProp: noScreenSize,
})<ScreenSizeProps>(({ screenSize }) => ({
  position: 'absolute',
  top: 0,
  left: 0,
  width: screenSize === ScreenSize.SMALL ? 282 : 313,
  zIndex: 0,
  pointerEvents: 'none',
  userSelect: 'none',
}));

type RouterButtonProps = ButtonProps & {
  component?: React.ElementType;
  to?: string;
};

const GetStartedButton = styled(Button, {
  shouldForwardProp: noScreenSize,
})<RouterButtonProps & ScreenSizeProps>(({ theme, screenSize }) => ({
  alignSelf: screenSize === ScreenSize.SMALL ? 'stretch' : 'flex-start',
  // Figma width; height falls out of the label's line box plus its padding so
  // it tracks the type scale rather than being asserted.
  width: screenSize === ScreenSize.SMALL ? '100%' : 189,
  minWidth: 0,
  padding: `${theme.sizing.space2}px ${theme.sizing.space4}px`,
  // Half the derived height (54), so the ends are true semicircles.
  borderRadius: 27,
  backgroundColor: theme.palette.designSystem.surface.atlanticNavy,
  color: theme.palette.designSystem.surface.white,
  ...theme.typography.mediumLabel,
  textTransform: 'none',
  '&:hover': {
    backgroundColor: theme.palette.designSystem.surface.atlanticNavy,
  },
}));

// Wrapper rather than the <img> itself — ImageWithSkeleton supplies the
// element, this just positions it at the foot of the card.
// Sits at the bottom of its card; the card's gap keeps it clear of the text.
const StepIllustration = styled(Box)({
  marginTop: 'auto',
  width: '100%',
});

const PatternDetail = styled('img')({
  position: 'absolute',
  width: 124,
  zIndex: 0,
  pointerEvents: 'none',
  userSelect: 'none',
});

const STEPS = [
  { key: 'step1', image: stepCard1 },
  { key: 'step2', image: stepCard2 },
  { key: 'step3', image: stepCard3 },
  // Figma reuses step 1's papers for the second Mix It Up upload.
  { key: 'step4', image: stepCard1 },
  { key: 'step5', image: stepCard3 },
] as const;

export default function Landing({ screenSize }: ScreenSizeProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const navigate = useNavigate();
  const { userStatus } = useMicroCoachDataState();
  const isLarge = screenSize === ScreenSize.LARGE;

  /*
   * A signed-in teacher already has an account, so "Get started" means the app.
   * This used to call the local-state signOut first, a leftover from the mocked
   * wizard's demo loop. That cleared the header but left the Cognito session
   * alive, so the user looked logged out until the next refresh restored them —
   * and a fresh signup on top of the live session fails at awsSignIn.
   */
  const handleGetStarted = () => {
    navigate(userStatus === UserStatusType.LOGGEDIN ? '/dashboard' : '/signup');
  };

  // Page-level readiness covers things the whole layout depends on — currently
  // just the copy. Images are not here: each one owns its loading state via
  // ImageWithSkeleton. Add a flag when this page grows an API dependency.
  const isReady = useAllReady(useI18nReady());

  if (!isReady) {
    return <LandingSkeleton screenSize={screenSize} />;
  }

  const getStartedButton = (
    <GetStartedButton
      onClick={handleGetStarted}
      screenSize={screenSize}
      disableElevation
      endIcon={<ArrowOutwardIcon sx={{ fontSize: 20 }} />}
      // Figma puts 74px above the button on desktop: the Stack's 32px
      // gap plus 42px here. No token on the scale for that.
      sx={{ mt: isLarge ? '42px' : undefined }}
    >
      {t('hero.getstarted')}
    </GetStartedButton>
  );

  return (
    // The PatternDetail overhangs run past the gutter until ~1520px, which
    // would widen the page. `clip`, not `hidden`, so this isn't a scroll
    // container (no trackpad scroll, sticky children still work).
    // The one cream page (dev QA 2026-10-30); the app container is cool white.
    <Box
      sx={{
        position: 'relative',
        overflowX: 'clip',
        flexGrow: 1,
        bgcolor: 'designSystem.background.cream',
      }}
    >
      <HeaderPattern
        screenSize={screenSize}
        src={landingPagePattern}
        alt=""
        aria-hidden
      />

      <Box sx={{ position: 'relative', zIndex: 1 }}>
        <ContentRow
          screenSize={screenSize}
          sx={{
            display: 'flex',
            flexDirection: isLarge ? 'row' : 'column',
            alignItems: isLarge ? 'flex-start' : 'stretch',
            gap: isLarge
              ? `${theme.sizing.space12}px`
              : `${theme.sizing.space7}px`,
            // Figma y-offset for the hero; no near token on the scale.
            pt: isLarge ? '218px' : `${theme.sizing.space8}px`,
          }}
        >
          <Stack
            sx={{
              flex: '1 1 0',
              minWidth: 0,
              gap: `${theme.sizing.space6}px`,
            }}
          >
            <Typography
              variant="title"
              sx={{ color: 'designSystem.background.navyBlue' }}
            >
              {t('hero.title')}
            </Typography>
            <Typography
              variant="paragraph1"
              sx={{
                maxWidth: isLarge ? 485 : '100%',
                color: 'designSystem.surface.black',
              }}
            >
              {t('hero.body')}
            </Typography>
            {screenSize === ScreenSize.SMALL ? (
              // rev4 FrontPage_Mobile: the pilot caveat sits ~12 under the
              // button, phones only.
              <Stack sx={{ gap: `${theme.sizing.space2}px` }}>
                {getStartedButton}
                <Typography
                  variant="smallNote"
                  sx={{ textAlign: 'center', color: 'designSystem.surface.black' }}
                >
                  {t('hero.desktopNote')}
                </Typography>
              </Stack>
            ) : (
              getStartedButton
            )}
          </Stack>

          <Box
            sx={{
              position: 'relative',
              flex: isLarge ? '0 0 640px' : '1 1 auto',
              width: '100%',
            }}
          >
            {/* Figma: 640x594 at 1920, 648x601 at 744, 353x327 at 393. */}
            <ImageWithSkeleton
              src={heroClassroom}
              alt={t('hero.imageAlt')}
              borderRadius={`${theme.sizing.heroImageRadius}px`}
              sx={{
                width: '100%',
                maxWidth: isLarge ? 640 : '100%',
                aspectRatio: heroAspectRatio(screenSize),
                objectFit: 'cover',
                // The Figma pattern transform crops just below the top.
                objectPosition: 'center 8%',
                borderRadius: `${theme.sizing.heroImageRadius}px`,
              }}
            />
            {isLarge && (
              <PatternDetail
                src={landingPagePatternDetail}
                alt=""
                aria-hidden
                sx={{ bottom: -70, right: -60 }}
              />
            )}
          </Box>
        </ContentRow>

        <ContentRow
          narrow
          screenSize={screenSize}
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: `${isLarge ? theme.sizing.space6 : theme.sizing.space5}px`,
            // Figma y-offset for the section; no near token on the scale.
            pt: isLarge ? '330px' : `${theme.sizing.space12}px`,
            pb: isLarge
              ? `${theme.sizing.space14}px`
              : `${theme.sizing.space11}px`,
          }}
        >
          <Typography
            variant="h1"
            sx={{ color: 'designSystem.surface.atlanticNavy' }}
          >
            {t('howItWorks.title')}
          </Typography>

          <StepPanel screenSize={screenSize} sx={{ position: 'relative' }}>
            {/* Figma: overlaps the panel's bottom-left corner. LARGE only —
                the 20px gutter below that leaves no room for the overhang. */}
            {isLarge && (
              <PatternDetail
                src={landingPagePatternDetail}
                alt=""
                aria-hidden
                sx={{ bottom: -80, left: -61, transform: 'scaleX(-1)' }}
              />
            )}
            <StepGrid screenSize={screenSize}>
              {STEPS.map(({ key: stepKey, image }) => (
                <StepColumn key={stepKey} screenSize={screenSize}>
                  <Typography
                    variant="h3"
                    sx={{ color: 'designSystem.surface.white' }}
                  >
                    {t(`howItWorks.${stepKey}.label`)}
                  </Typography>
                  <StepCard screenSize={screenSize}>
                    <StepCardText>
                      {/* Figma card titles are 32px in a 36px line box (h2). */}
                      <Typography
                        variant="h2"
                        sx={{ color: 'designSystem.surface.black' }}
                      >
                        {t(`howItWorks.${stepKey}.title`)}
                      </Typography>
                      <Typography
                        variant="paragraph2"
                        sx={{ color: 'designSystem.surface.black' }}
                      >
                        {t(`howItWorks.${stepKey}.body`)}
                      </Typography>
                    </StepCardText>
                    <StepIllustration>
                      <ImageWithSkeleton
                        src={image}
                        alt=""
                        borderRadius={`${theme.sizing.space1}px`}
                        sx={{ maxWidth: '100%', height: 'auto', mx: 'auto' }}
                      />
                    </StepIllustration>
                  </StepCard>
                </StepColumn>
              ))}
            </StepGrid>
          </StepPanel>
        </ContentRow>

        {/* Frontpage frame: "See it in action". About 240 under the step
            panel at 1920, made of How it works' bottom padding and this
            section's top padding; 120 above the footer, as How it works. */}
        <ContentRow
          narrow
          screenSize={screenSize}
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: `${theme.sizing.space6}px`,
            pt: isLarge
              ? `${theme.sizing.space14}px`
              : `${theme.sizing.space11}px`,
            pb: isLarge
              ? `${theme.sizing.space14}px`
              : `${theme.sizing.space11}px`,
          }}
        >
          <Stack sx={{ gap: `${theme.sizing.space3}px` }}>
            <Typography
              variant="h1"
              sx={{ color: 'designSystem.surface.atlanticNavy' }}
            >
              {t('seeItInAction.title')}
            </Typography>
            <Typography
              variant="paragraph1"
              sx={{ color: 'designSystem.surface.black' }}
            >
              <Box
                component="span"
                sx={{ fontWeight: 500, color: 'designSystem.surface.atlanticNavy' }}
              >
                {t('seeItInAction.lead')}
              </Box>{' '}
              {t('seeItInAction.body')}
            </Typography>
          </Stack>
          <YouTubeVideo
            src={`https://www.youtube.com/embed/${WALKTHROUGH_VIDEO_ID}`}
            title={t('seeItInAction.title')}
            allow="encrypted-media"
            allowFullScreen
          />
        </ContentRow>
      </Box>
    </Box>
  );
}
