/* tslint:disable */
/* eslint-disable */
// this is an auto generated file. This will be overwritten

export const publishSession = /* GraphQL */ `
  mutation PublishSession($sessionId: ID!) {
    publishSession(sessionId: $sessionId) {
      id
      classId
      sessionLabel
      weekLabel
      weekNumber
      weekStart
      topic
      ccssStandards
      status
      publishStatus
      studentWorksAnalyzed
      studentsWithStrongUnderstanding
      studentsWithStrongUnderstandingIds
      studentIdsNeedingSupport
      ppqAssessmentId
      postPpqAssessmentId
      selectedMisconceptionId
      assessments {
        items {
          id
          classId
          sessionId
          assessmentCode
          type
          weekNumber
          uploadId
          classPercentCorrect
          questions {
            questionNumber
            docxQuestion
            questionText
            ccssStandard
            correctAnswer
            classPercentCorrect
            answerChoices {
              letter
              content
              isCorrect
              __typename
            }
            __typename
          }
          responses {
            items {
              id
              assessmentId
              classId
              sessionId
              studentRef
              totalScore
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      misconceptions {
        items {
          id
          sessionId
          classId
          activity {
            items {
              id
              misconceptionId
              sessionId
              classId
              activityType
              title
              isSelected
              selectLabel
              detailStatus
              routine
              durationMinutes
              durationLabel
              targets
              instructionalMove
              strategyTag
              phases
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          rank
          badge
          title
          titleCased
          shortLabel
          description
          consequence
          prevalence {
            level
            label
            studentsNeedingSupport
            studentsUnderstood
            studentsNoResponse
            totalAnalyzed
            supportSummaryLabel
            understoodSummaryLabel
            shortCountLabel
            __typename
          }
          detailStatus
          studentWork
          skillContext
          responseEvidence {
            questionNumber
            answers
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      pregeneratedNextSteps
      pipelineOutput
      mathCheck
      mathCorrect
      evaluationResults
      questionStats {
        questionNumber
        percentCorrect
        questionText
        options {
          letter
          text
          percentChosen
          isCorrect
          studentNames
          __typename
        }
        __typename
      }
      reflectionResults {
        activityId
        misconceptionId
        questionCount
        averagePercentCorrectBefore
        averagePercentCorrectAfter
        averageQuestionsCorrectBefore
        averageQuestionsCorrectAfter
        improvedStudentCount
        studentResults {
          studentId
          studentName
          questionsCorrectBefore
          questionsCorrectAfter
          __typename
        }
        questionResults {
          questionNumber
          questionText
          beforeQuestionText
          afterQuestionText
          beforeStandard
          afterStandard
          percentCorrectBefore
          percentCorrectAfter
          beforeAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          afterAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          __typename
        }
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const checkSessionMath = /* GraphQL */ `
  mutation CheckSessionMath($sessionId: ID!) {
    checkSessionMath(sessionId: $sessionId) {
      id
      classId
      sessionLabel
      weekLabel
      weekNumber
      weekStart
      topic
      ccssStandards
      status
      publishStatus
      studentWorksAnalyzed
      studentsWithStrongUnderstanding
      studentsWithStrongUnderstandingIds
      studentIdsNeedingSupport
      ppqAssessmentId
      postPpqAssessmentId
      selectedMisconceptionId
      assessments {
        items {
          id
          classId
          sessionId
          assessmentCode
          type
          weekNumber
          uploadId
          classPercentCorrect
          questions {
            questionNumber
            docxQuestion
            questionText
            ccssStandard
            correctAnswer
            classPercentCorrect
            answerChoices {
              letter
              content
              isCorrect
              __typename
            }
            __typename
          }
          responses {
            items {
              id
              assessmentId
              classId
              sessionId
              studentRef
              totalScore
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      misconceptions {
        items {
          id
          sessionId
          classId
          activity {
            items {
              id
              misconceptionId
              sessionId
              classId
              activityType
              title
              isSelected
              selectLabel
              detailStatus
              routine
              durationMinutes
              durationLabel
              targets
              instructionalMove
              strategyTag
              phases
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          rank
          badge
          title
          titleCased
          shortLabel
          description
          consequence
          prevalence {
            level
            label
            studentsNeedingSupport
            studentsUnderstood
            studentsNoResponse
            totalAnalyzed
            supportSummaryLabel
            understoodSummaryLabel
            shortCountLabel
            __typename
          }
          detailStatus
          studentWork
          skillContext
          responseEvidence {
            questionNumber
            answers
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      pregeneratedNextSteps
      pipelineOutput
      mathCheck
      mathCorrect
      evaluationResults
      questionStats {
        questionNumber
        percentCorrect
        questionText
        options {
          letter
          text
          percentChosen
          isCorrect
          studentNames
          __typename
        }
        __typename
      }
      reflectionResults {
        activityId
        misconceptionId
        questionCount
        averagePercentCorrectBefore
        averagePercentCorrectAfter
        averageQuestionsCorrectBefore
        averageQuestionsCorrectAfter
        improvedStudentCount
        studentResults {
          studentId
          studentName
          questionsCorrectBefore
          questionsCorrectAfter
          __typename
        }
        questionResults {
          questionNumber
          questionText
          beforeQuestionText
          afterQuestionText
          beforeStandard
          afterStandard
          percentCorrectBefore
          percentCorrectAfter
          beforeAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          afterAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          __typename
        }
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const correctSessionMath = /* GraphQL */ `
  mutation CorrectSessionMath($sessionId: ID!, $issues: AWSJSON!) {
    correctSessionMath(sessionId: $sessionId, issues: $issues) {
      id
      classId
      sessionLabel
      weekLabel
      weekNumber
      weekStart
      topic
      ccssStandards
      status
      publishStatus
      studentWorksAnalyzed
      studentsWithStrongUnderstanding
      studentsWithStrongUnderstandingIds
      studentIdsNeedingSupport
      ppqAssessmentId
      postPpqAssessmentId
      selectedMisconceptionId
      assessments {
        items {
          id
          classId
          sessionId
          assessmentCode
          type
          weekNumber
          uploadId
          classPercentCorrect
          questions {
            questionNumber
            docxQuestion
            questionText
            ccssStandard
            correctAnswer
            classPercentCorrect
            answerChoices {
              letter
              content
              isCorrect
              __typename
            }
            __typename
          }
          responses {
            items {
              id
              assessmentId
              classId
              sessionId
              studentRef
              totalScore
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      misconceptions {
        items {
          id
          sessionId
          classId
          activity {
            items {
              id
              misconceptionId
              sessionId
              classId
              activityType
              title
              isSelected
              selectLabel
              detailStatus
              routine
              durationMinutes
              durationLabel
              targets
              instructionalMove
              strategyTag
              phases
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          rank
          badge
          title
          titleCased
          shortLabel
          description
          consequence
          prevalence {
            level
            label
            studentsNeedingSupport
            studentsUnderstood
            studentsNoResponse
            totalAnalyzed
            supportSummaryLabel
            understoodSummaryLabel
            shortCountLabel
            __typename
          }
          detailStatus
          studentWork
          skillContext
          responseEvidence {
            questionNumber
            answers
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      pregeneratedNextSteps
      pipelineOutput
      mathCheck
      mathCorrect
      evaluationResults
      questionStats {
        questionNumber
        percentCorrect
        questionText
        options {
          letter
          text
          percentChosen
          isCorrect
          studentNames
          __typename
        }
        __typename
      }
      reflectionResults {
        activityId
        misconceptionId
        questionCount
        averagePercentCorrectBefore
        averagePercentCorrectAfter
        averageQuestionsCorrectBefore
        averageQuestionsCorrectAfter
        improvedStudentCount
        studentResults {
          studentId
          studentName
          questionsCorrectBefore
          questionsCorrectAfter
          __typename
        }
        questionResults {
          questionNumber
          questionText
          beforeQuestionText
          afterQuestionText
          beforeStandard
          afterStandard
          percentCorrectBefore
          percentCorrectAfter
          beforeAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          afterAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          __typename
        }
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const applySessionEdits = /* GraphQL */ `
  mutation ApplySessionEdits($sessionId: ID!, $edits: AWSJSON!) {
    applySessionEdits(sessionId: $sessionId, edits: $edits) {
      id
      classId
      sessionLabel
      weekLabel
      weekNumber
      weekStart
      topic
      ccssStandards
      status
      publishStatus
      studentWorksAnalyzed
      studentsWithStrongUnderstanding
      studentsWithStrongUnderstandingIds
      studentIdsNeedingSupport
      ppqAssessmentId
      postPpqAssessmentId
      selectedMisconceptionId
      assessments {
        items {
          id
          classId
          sessionId
          assessmentCode
          type
          weekNumber
          uploadId
          classPercentCorrect
          questions {
            questionNumber
            docxQuestion
            questionText
            ccssStandard
            correctAnswer
            classPercentCorrect
            answerChoices {
              letter
              content
              isCorrect
              __typename
            }
            __typename
          }
          responses {
            items {
              id
              assessmentId
              classId
              sessionId
              studentRef
              totalScore
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      misconceptions {
        items {
          id
          sessionId
          classId
          activity {
            items {
              id
              misconceptionId
              sessionId
              classId
              activityType
              title
              isSelected
              selectLabel
              detailStatus
              routine
              durationMinutes
              durationLabel
              targets
              instructionalMove
              strategyTag
              phases
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          rank
          badge
          title
          titleCased
          shortLabel
          description
          consequence
          prevalence {
            level
            label
            studentsNeedingSupport
            studentsUnderstood
            studentsNoResponse
            totalAnalyzed
            supportSummaryLabel
            understoodSummaryLabel
            shortCountLabel
            __typename
          }
          detailStatus
          studentWork
          skillContext
          responseEvidence {
            questionNumber
            answers
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      pregeneratedNextSteps
      pipelineOutput
      mathCheck
      mathCorrect
      evaluationResults
      questionStats {
        questionNumber
        percentCorrect
        questionText
        options {
          letter
          text
          percentChosen
          isCorrect
          studentNames
          __typename
        }
        __typename
      }
      reflectionResults {
        activityId
        misconceptionId
        questionCount
        averagePercentCorrectBefore
        averagePercentCorrectAfter
        averageQuestionsCorrectBefore
        averageQuestionsCorrectAfter
        improvedStudentCount
        studentResults {
          studentId
          studentName
          questionsCorrectBefore
          questionsCorrectAfter
          __typename
        }
        questionResults {
          questionNumber
          questionText
          beforeQuestionText
          afterQuestionText
          beforeStandard
          afterStandard
          percentCorrectBefore
          percentCorrectAfter
          beforeAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          afterAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          __typename
        }
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachUser = /* GraphQL */ `
  mutation CreateMicroCoachUser(
    $input: CreateMicroCoachUserInput!
    $condition: ModelMicroCoachUserConditionInput
  ) {
    createMicroCoachUser(input: $input, condition: $condition) {
      id
      cognitoId
      email
      firstName
      lastName
      school
      profilePicPath
      classes {
        items {
          id
          userId
          sessions {
            items {
              id
              classId
              sessionLabel
              weekLabel
              weekNumber
              weekStart
              topic
              ccssStandards
              status
              publishStatus
              studentWorksAnalyzed
              studentsWithStrongUnderstanding
              studentsWithStrongUnderstandingIds
              studentIdsNeedingSupport
              ppqAssessmentId
              postPpqAssessmentId
              selectedMisconceptionId
              pregeneratedNextSteps
              pipelineOutput
              mathCheck
              mathCorrect
              evaluationResults
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          students {
            items {
              id
              classId
              name
              externalId
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          name
          grade
          state
          schoolYear
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      role
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachUser = /* GraphQL */ `
  mutation UpdateMicroCoachUser(
    $input: UpdateMicroCoachUserInput!
    $condition: ModelMicroCoachUserConditionInput
  ) {
    updateMicroCoachUser(input: $input, condition: $condition) {
      id
      cognitoId
      email
      firstName
      lastName
      school
      profilePicPath
      classes {
        items {
          id
          userId
          sessions {
            items {
              id
              classId
              sessionLabel
              weekLabel
              weekNumber
              weekStart
              topic
              ccssStandards
              status
              publishStatus
              studentWorksAnalyzed
              studentsWithStrongUnderstanding
              studentsWithStrongUnderstandingIds
              studentIdsNeedingSupport
              ppqAssessmentId
              postPpqAssessmentId
              selectedMisconceptionId
              pregeneratedNextSteps
              pipelineOutput
              mathCheck
              mathCorrect
              evaluationResults
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          students {
            items {
              id
              classId
              name
              externalId
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          name
          grade
          state
          schoolYear
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      role
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachUser = /* GraphQL */ `
  mutation DeleteMicroCoachUser(
    $input: DeleteMicroCoachUserInput!
    $condition: ModelMicroCoachUserConditionInput
  ) {
    deleteMicroCoachUser(input: $input, condition: $condition) {
      id
      cognitoId
      email
      firstName
      lastName
      school
      profilePicPath
      classes {
        items {
          id
          userId
          sessions {
            items {
              id
              classId
              sessionLabel
              weekLabel
              weekNumber
              weekStart
              topic
              ccssStandards
              status
              publishStatus
              studentWorksAnalyzed
              studentsWithStrongUnderstanding
              studentsWithStrongUnderstandingIds
              studentIdsNeedingSupport
              ppqAssessmentId
              postPpqAssessmentId
              selectedMisconceptionId
              pregeneratedNextSteps
              pipelineOutput
              mathCheck
              mathCorrect
              evaluationResults
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          students {
            items {
              id
              classId
              name
              externalId
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          name
          grade
          state
          schoolYear
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      role
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachRosterTeacher = /* GraphQL */ `
  mutation CreateMicroCoachRosterTeacher(
    $input: CreateMicroCoachRosterTeacherInput!
    $condition: ModelMicroCoachRosterTeacherConditionInput
  ) {
    createMicroCoachRosterTeacher(input: $input, condition: $condition) {
      email
      school
      note
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachRosterTeacher = /* GraphQL */ `
  mutation UpdateMicroCoachRosterTeacher(
    $input: UpdateMicroCoachRosterTeacherInput!
    $condition: ModelMicroCoachRosterTeacherConditionInput
  ) {
    updateMicroCoachRosterTeacher(input: $input, condition: $condition) {
      email
      school
      note
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachRosterTeacher = /* GraphQL */ `
  mutation DeleteMicroCoachRosterTeacher(
    $input: DeleteMicroCoachRosterTeacherInput!
    $condition: ModelMicroCoachRosterTeacherConditionInput
  ) {
    deleteMicroCoachRosterTeacher(input: $input, condition: $condition) {
      email
      school
      note
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachClassroom = /* GraphQL */ `
  mutation CreateMicroCoachClassroom(
    $input: CreateMicroCoachClassroomInput!
    $condition: ModelMicroCoachClassroomConditionInput
  ) {
    createMicroCoachClassroom(input: $input, condition: $condition) {
      id
      userId
      sessions {
        items {
          id
          classId
          sessionLabel
          weekLabel
          weekNumber
          weekStart
          topic
          ccssStandards
          status
          publishStatus
          studentWorksAnalyzed
          studentsWithStrongUnderstanding
          studentsWithStrongUnderstandingIds
          studentIdsNeedingSupport
          ppqAssessmentId
          postPpqAssessmentId
          selectedMisconceptionId
          assessments {
            items {
              id
              classId
              sessionId
              assessmentCode
              type
              weekNumber
              uploadId
              classPercentCorrect
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          misconceptions {
            items {
              id
              sessionId
              classId
              rank
              badge
              title
              titleCased
              shortLabel
              description
              consequence
              detailStatus
              studentWork
              skillContext
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          pregeneratedNextSteps
          pipelineOutput
          mathCheck
          mathCorrect
          evaluationResults
          questionStats {
            questionNumber
            percentCorrect
            questionText
            options {
              letter
              text
              percentChosen
              isCorrect
              studentNames
              __typename
            }
            __typename
          }
          reflectionResults {
            activityId
            misconceptionId
            questionCount
            averagePercentCorrectBefore
            averagePercentCorrectAfter
            averageQuestionsCorrectBefore
            averageQuestionsCorrectAfter
            improvedStudentCount
            studentResults {
              studentId
              studentName
              questionsCorrectBefore
              questionsCorrectAfter
              __typename
            }
            questionResults {
              questionNumber
              questionText
              beforeQuestionText
              afterQuestionText
              beforeStandard
              afterStandard
              percentCorrectBefore
              percentCorrectAfter
              __typename
            }
            __typename
          }
          uploads {
            items {
              id
              userId
              cognitoId
              classId
              sessionId
              assessmentType
              docxKey
              xlsxKey
              weekStart
              weekLabel
              status
              error
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      students {
        items {
          id
          classId
          name
          externalId
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      name
      grade
      state
      schoolYear
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachClassroom = /* GraphQL */ `
  mutation UpdateMicroCoachClassroom(
    $input: UpdateMicroCoachClassroomInput!
    $condition: ModelMicroCoachClassroomConditionInput
  ) {
    updateMicroCoachClassroom(input: $input, condition: $condition) {
      id
      userId
      sessions {
        items {
          id
          classId
          sessionLabel
          weekLabel
          weekNumber
          weekStart
          topic
          ccssStandards
          status
          publishStatus
          studentWorksAnalyzed
          studentsWithStrongUnderstanding
          studentsWithStrongUnderstandingIds
          studentIdsNeedingSupport
          ppqAssessmentId
          postPpqAssessmentId
          selectedMisconceptionId
          assessments {
            items {
              id
              classId
              sessionId
              assessmentCode
              type
              weekNumber
              uploadId
              classPercentCorrect
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          misconceptions {
            items {
              id
              sessionId
              classId
              rank
              badge
              title
              titleCased
              shortLabel
              description
              consequence
              detailStatus
              studentWork
              skillContext
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          pregeneratedNextSteps
          pipelineOutput
          mathCheck
          mathCorrect
          evaluationResults
          questionStats {
            questionNumber
            percentCorrect
            questionText
            options {
              letter
              text
              percentChosen
              isCorrect
              studentNames
              __typename
            }
            __typename
          }
          reflectionResults {
            activityId
            misconceptionId
            questionCount
            averagePercentCorrectBefore
            averagePercentCorrectAfter
            averageQuestionsCorrectBefore
            averageQuestionsCorrectAfter
            improvedStudentCount
            studentResults {
              studentId
              studentName
              questionsCorrectBefore
              questionsCorrectAfter
              __typename
            }
            questionResults {
              questionNumber
              questionText
              beforeQuestionText
              afterQuestionText
              beforeStandard
              afterStandard
              percentCorrectBefore
              percentCorrectAfter
              __typename
            }
            __typename
          }
          uploads {
            items {
              id
              userId
              cognitoId
              classId
              sessionId
              assessmentType
              docxKey
              xlsxKey
              weekStart
              weekLabel
              status
              error
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      students {
        items {
          id
          classId
          name
          externalId
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      name
      grade
      state
      schoolYear
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachClassroom = /* GraphQL */ `
  mutation DeleteMicroCoachClassroom(
    $input: DeleteMicroCoachClassroomInput!
    $condition: ModelMicroCoachClassroomConditionInput
  ) {
    deleteMicroCoachClassroom(input: $input, condition: $condition) {
      id
      userId
      sessions {
        items {
          id
          classId
          sessionLabel
          weekLabel
          weekNumber
          weekStart
          topic
          ccssStandards
          status
          publishStatus
          studentWorksAnalyzed
          studentsWithStrongUnderstanding
          studentsWithStrongUnderstandingIds
          studentIdsNeedingSupport
          ppqAssessmentId
          postPpqAssessmentId
          selectedMisconceptionId
          assessments {
            items {
              id
              classId
              sessionId
              assessmentCode
              type
              weekNumber
              uploadId
              classPercentCorrect
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          misconceptions {
            items {
              id
              sessionId
              classId
              rank
              badge
              title
              titleCased
              shortLabel
              description
              consequence
              detailStatus
              studentWork
              skillContext
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          pregeneratedNextSteps
          pipelineOutput
          mathCheck
          mathCorrect
          evaluationResults
          questionStats {
            questionNumber
            percentCorrect
            questionText
            options {
              letter
              text
              percentChosen
              isCorrect
              studentNames
              __typename
            }
            __typename
          }
          reflectionResults {
            activityId
            misconceptionId
            questionCount
            averagePercentCorrectBefore
            averagePercentCorrectAfter
            averageQuestionsCorrectBefore
            averageQuestionsCorrectAfter
            improvedStudentCount
            studentResults {
              studentId
              studentName
              questionsCorrectBefore
              questionsCorrectAfter
              __typename
            }
            questionResults {
              questionNumber
              questionText
              beforeQuestionText
              afterQuestionText
              beforeStandard
              afterStandard
              percentCorrectBefore
              percentCorrectAfter
              __typename
            }
            __typename
          }
          uploads {
            items {
              id
              userId
              cognitoId
              classId
              sessionId
              assessmentType
              docxKey
              xlsxKey
              weekStart
              weekLabel
              status
              error
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      students {
        items {
          id
          classId
          name
          externalId
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      name
      grade
      state
      schoolYear
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachStudent = /* GraphQL */ `
  mutation CreateMicroCoachStudent(
    $input: CreateMicroCoachStudentInput!
    $condition: ModelMicroCoachStudentConditionInput
  ) {
    createMicroCoachStudent(input: $input, condition: $condition) {
      id
      classId
      name
      externalId
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachStudent = /* GraphQL */ `
  mutation UpdateMicroCoachStudent(
    $input: UpdateMicroCoachStudentInput!
    $condition: ModelMicroCoachStudentConditionInput
  ) {
    updateMicroCoachStudent(input: $input, condition: $condition) {
      id
      classId
      name
      externalId
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachStudent = /* GraphQL */ `
  mutation DeleteMicroCoachStudent(
    $input: DeleteMicroCoachStudentInput!
    $condition: ModelMicroCoachStudentConditionInput
  ) {
    deleteMicroCoachStudent(input: $input, condition: $condition) {
      id
      classId
      name
      externalId
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachSession = /* GraphQL */ `
  mutation CreateMicroCoachSession(
    $input: CreateMicroCoachSessionInput!
    $condition: ModelMicroCoachSessionConditionInput
  ) {
    createMicroCoachSession(input: $input, condition: $condition) {
      id
      classId
      sessionLabel
      weekLabel
      weekNumber
      weekStart
      topic
      ccssStandards
      status
      publishStatus
      studentWorksAnalyzed
      studentsWithStrongUnderstanding
      studentsWithStrongUnderstandingIds
      studentIdsNeedingSupport
      ppqAssessmentId
      postPpqAssessmentId
      selectedMisconceptionId
      assessments {
        items {
          id
          classId
          sessionId
          assessmentCode
          type
          weekNumber
          uploadId
          classPercentCorrect
          questions {
            questionNumber
            docxQuestion
            questionText
            ccssStandard
            correctAnswer
            classPercentCorrect
            answerChoices {
              letter
              content
              isCorrect
              __typename
            }
            __typename
          }
          responses {
            items {
              id
              assessmentId
              classId
              sessionId
              studentRef
              totalScore
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      misconceptions {
        items {
          id
          sessionId
          classId
          activity {
            items {
              id
              misconceptionId
              sessionId
              classId
              activityType
              title
              isSelected
              selectLabel
              detailStatus
              routine
              durationMinutes
              durationLabel
              targets
              instructionalMove
              strategyTag
              phases
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          rank
          badge
          title
          titleCased
          shortLabel
          description
          consequence
          prevalence {
            level
            label
            studentsNeedingSupport
            studentsUnderstood
            studentsNoResponse
            totalAnalyzed
            supportSummaryLabel
            understoodSummaryLabel
            shortCountLabel
            __typename
          }
          detailStatus
          studentWork
          skillContext
          responseEvidence {
            questionNumber
            answers
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      pregeneratedNextSteps
      pipelineOutput
      mathCheck
      mathCorrect
      evaluationResults
      questionStats {
        questionNumber
        percentCorrect
        questionText
        options {
          letter
          text
          percentChosen
          isCorrect
          studentNames
          __typename
        }
        __typename
      }
      reflectionResults {
        activityId
        misconceptionId
        questionCount
        averagePercentCorrectBefore
        averagePercentCorrectAfter
        averageQuestionsCorrectBefore
        averageQuestionsCorrectAfter
        improvedStudentCount
        studentResults {
          studentId
          studentName
          questionsCorrectBefore
          questionsCorrectAfter
          __typename
        }
        questionResults {
          questionNumber
          questionText
          beforeQuestionText
          afterQuestionText
          beforeStandard
          afterStandard
          percentCorrectBefore
          percentCorrectAfter
          beforeAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          afterAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          __typename
        }
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachSession = /* GraphQL */ `
  mutation UpdateMicroCoachSession(
    $input: UpdateMicroCoachSessionInput!
    $condition: ModelMicroCoachSessionConditionInput
  ) {
    updateMicroCoachSession(input: $input, condition: $condition) {
      id
      classId
      sessionLabel
      weekLabel
      weekNumber
      weekStart
      topic
      ccssStandards
      status
      publishStatus
      studentWorksAnalyzed
      studentsWithStrongUnderstanding
      studentsWithStrongUnderstandingIds
      studentIdsNeedingSupport
      ppqAssessmentId
      postPpqAssessmentId
      selectedMisconceptionId
      assessments {
        items {
          id
          classId
          sessionId
          assessmentCode
          type
          weekNumber
          uploadId
          classPercentCorrect
          questions {
            questionNumber
            docxQuestion
            questionText
            ccssStandard
            correctAnswer
            classPercentCorrect
            answerChoices {
              letter
              content
              isCorrect
              __typename
            }
            __typename
          }
          responses {
            items {
              id
              assessmentId
              classId
              sessionId
              studentRef
              totalScore
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      misconceptions {
        items {
          id
          sessionId
          classId
          activity {
            items {
              id
              misconceptionId
              sessionId
              classId
              activityType
              title
              isSelected
              selectLabel
              detailStatus
              routine
              durationMinutes
              durationLabel
              targets
              instructionalMove
              strategyTag
              phases
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          rank
          badge
          title
          titleCased
          shortLabel
          description
          consequence
          prevalence {
            level
            label
            studentsNeedingSupport
            studentsUnderstood
            studentsNoResponse
            totalAnalyzed
            supportSummaryLabel
            understoodSummaryLabel
            shortCountLabel
            __typename
          }
          detailStatus
          studentWork
          skillContext
          responseEvidence {
            questionNumber
            answers
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      pregeneratedNextSteps
      pipelineOutput
      mathCheck
      mathCorrect
      evaluationResults
      questionStats {
        questionNumber
        percentCorrect
        questionText
        options {
          letter
          text
          percentChosen
          isCorrect
          studentNames
          __typename
        }
        __typename
      }
      reflectionResults {
        activityId
        misconceptionId
        questionCount
        averagePercentCorrectBefore
        averagePercentCorrectAfter
        averageQuestionsCorrectBefore
        averageQuestionsCorrectAfter
        improvedStudentCount
        studentResults {
          studentId
          studentName
          questionsCorrectBefore
          questionsCorrectAfter
          __typename
        }
        questionResults {
          questionNumber
          questionText
          beforeQuestionText
          afterQuestionText
          beforeStandard
          afterStandard
          percentCorrectBefore
          percentCorrectAfter
          beforeAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          afterAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          __typename
        }
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachSession = /* GraphQL */ `
  mutation DeleteMicroCoachSession(
    $input: DeleteMicroCoachSessionInput!
    $condition: ModelMicroCoachSessionConditionInput
  ) {
    deleteMicroCoachSession(input: $input, condition: $condition) {
      id
      classId
      sessionLabel
      weekLabel
      weekNumber
      weekStart
      topic
      ccssStandards
      status
      publishStatus
      studentWorksAnalyzed
      studentsWithStrongUnderstanding
      studentsWithStrongUnderstandingIds
      studentIdsNeedingSupport
      ppqAssessmentId
      postPpqAssessmentId
      selectedMisconceptionId
      assessments {
        items {
          id
          classId
          sessionId
          assessmentCode
          type
          weekNumber
          uploadId
          classPercentCorrect
          questions {
            questionNumber
            docxQuestion
            questionText
            ccssStandard
            correctAnswer
            classPercentCorrect
            answerChoices {
              letter
              content
              isCorrect
              __typename
            }
            __typename
          }
          responses {
            items {
              id
              assessmentId
              classId
              sessionId
              studentRef
              totalScore
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      misconceptions {
        items {
          id
          sessionId
          classId
          activity {
            items {
              id
              misconceptionId
              sessionId
              classId
              activityType
              title
              isSelected
              selectLabel
              detailStatus
              routine
              durationMinutes
              durationLabel
              targets
              instructionalMove
              strategyTag
              phases
              createdAt
              updatedAt
              __typename
            }
            nextToken
            __typename
          }
          rank
          badge
          title
          titleCased
          shortLabel
          description
          consequence
          prevalence {
            level
            label
            studentsNeedingSupport
            studentsUnderstood
            studentsNoResponse
            totalAnalyzed
            supportSummaryLabel
            understoodSummaryLabel
            shortCountLabel
            __typename
          }
          detailStatus
          studentWork
          skillContext
          responseEvidence {
            questionNumber
            answers
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      pregeneratedNextSteps
      pipelineOutput
      mathCheck
      mathCorrect
      evaluationResults
      questionStats {
        questionNumber
        percentCorrect
        questionText
        options {
          letter
          text
          percentChosen
          isCorrect
          studentNames
          __typename
        }
        __typename
      }
      reflectionResults {
        activityId
        misconceptionId
        questionCount
        averagePercentCorrectBefore
        averagePercentCorrectAfter
        averageQuestionsCorrectBefore
        averageQuestionsCorrectAfter
        improvedStudentCount
        studentResults {
          studentId
          studentName
          questionsCorrectBefore
          questionsCorrectAfter
          __typename
        }
        questionResults {
          questionNumber
          questionText
          beforeQuestionText
          afterQuestionText
          beforeStandard
          afterStandard
          percentCorrectBefore
          percentCorrectAfter
          beforeAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          afterAnswers {
            letter
            text
            percentChosen
            isCorrect
            __typename
          }
          __typename
        }
        __typename
      }
      uploads {
        items {
          id
          userId
          cognitoId
          classId
          sessionId
          assessmentType
          docxKey
          xlsxKey
          weekStart
          weekLabel
          status
          error
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachUpload = /* GraphQL */ `
  mutation CreateMicroCoachUpload(
    $input: CreateMicroCoachUploadInput!
    $condition: ModelMicroCoachUploadConditionInput
  ) {
    createMicroCoachUpload(input: $input, condition: $condition) {
      id
      userId
      cognitoId
      classId
      sessionId
      assessmentType
      docxKey
      xlsxKey
      weekStart
      weekLabel
      status
      error
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachUpload = /* GraphQL */ `
  mutation UpdateMicroCoachUpload(
    $input: UpdateMicroCoachUploadInput!
    $condition: ModelMicroCoachUploadConditionInput
  ) {
    updateMicroCoachUpload(input: $input, condition: $condition) {
      id
      userId
      cognitoId
      classId
      sessionId
      assessmentType
      docxKey
      xlsxKey
      weekStart
      weekLabel
      status
      error
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachUpload = /* GraphQL */ `
  mutation DeleteMicroCoachUpload(
    $input: DeleteMicroCoachUploadInput!
    $condition: ModelMicroCoachUploadConditionInput
  ) {
    deleteMicroCoachUpload(input: $input, condition: $condition) {
      id
      userId
      cognitoId
      classId
      sessionId
      assessmentType
      docxKey
      xlsxKey
      weekStart
      weekLabel
      status
      error
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachAssessment = /* GraphQL */ `
  mutation CreateMicroCoachAssessment(
    $input: CreateMicroCoachAssessmentInput!
    $condition: ModelMicroCoachAssessmentConditionInput
  ) {
    createMicroCoachAssessment(input: $input, condition: $condition) {
      id
      classId
      sessionId
      assessmentCode
      type
      weekNumber
      uploadId
      classPercentCorrect
      questions {
        questionNumber
        docxQuestion
        questionText
        ccssStandard
        correctAnswer
        classPercentCorrect
        answerChoices {
          letter
          content
          isCorrect
          __typename
        }
        __typename
      }
      responses {
        items {
          id
          assessmentId
          classId
          sessionId
          studentRef
          totalScore
          questionResponses {
            questionNumber
            response
            isCorrect
            pointsEarned
            confidence
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachAssessment = /* GraphQL */ `
  mutation UpdateMicroCoachAssessment(
    $input: UpdateMicroCoachAssessmentInput!
    $condition: ModelMicroCoachAssessmentConditionInput
  ) {
    updateMicroCoachAssessment(input: $input, condition: $condition) {
      id
      classId
      sessionId
      assessmentCode
      type
      weekNumber
      uploadId
      classPercentCorrect
      questions {
        questionNumber
        docxQuestion
        questionText
        ccssStandard
        correctAnswer
        classPercentCorrect
        answerChoices {
          letter
          content
          isCorrect
          __typename
        }
        __typename
      }
      responses {
        items {
          id
          assessmentId
          classId
          sessionId
          studentRef
          totalScore
          questionResponses {
            questionNumber
            response
            isCorrect
            pointsEarned
            confidence
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachAssessment = /* GraphQL */ `
  mutation DeleteMicroCoachAssessment(
    $input: DeleteMicroCoachAssessmentInput!
    $condition: ModelMicroCoachAssessmentConditionInput
  ) {
    deleteMicroCoachAssessment(input: $input, condition: $condition) {
      id
      classId
      sessionId
      assessmentCode
      type
      weekNumber
      uploadId
      classPercentCorrect
      questions {
        questionNumber
        docxQuestion
        questionText
        ccssStandard
        correctAnswer
        classPercentCorrect
        answerChoices {
          letter
          content
          isCorrect
          __typename
        }
        __typename
      }
      responses {
        items {
          id
          assessmentId
          classId
          sessionId
          studentRef
          totalScore
          questionResponses {
            questionNumber
            response
            isCorrect
            pointsEarned
            confidence
            __typename
          }
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachStudentResponse = /* GraphQL */ `
  mutation CreateMicroCoachStudentResponse(
    $input: CreateMicroCoachStudentResponseInput!
    $condition: ModelMicroCoachStudentResponseConditionInput
  ) {
    createMicroCoachStudentResponse(input: $input, condition: $condition) {
      id
      assessmentId
      classId
      sessionId
      studentRef
      totalScore
      questionResponses {
        questionNumber
        response
        isCorrect
        pointsEarned
        confidence
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachStudentResponse = /* GraphQL */ `
  mutation UpdateMicroCoachStudentResponse(
    $input: UpdateMicroCoachStudentResponseInput!
    $condition: ModelMicroCoachStudentResponseConditionInput
  ) {
    updateMicroCoachStudentResponse(input: $input, condition: $condition) {
      id
      assessmentId
      classId
      sessionId
      studentRef
      totalScore
      questionResponses {
        questionNumber
        response
        isCorrect
        pointsEarned
        confidence
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachStudentResponse = /* GraphQL */ `
  mutation DeleteMicroCoachStudentResponse(
    $input: DeleteMicroCoachStudentResponseInput!
    $condition: ModelMicroCoachStudentResponseConditionInput
  ) {
    deleteMicroCoachStudentResponse(input: $input, condition: $condition) {
      id
      assessmentId
      classId
      sessionId
      studentRef
      totalScore
      questionResponses {
        questionNumber
        response
        isCorrect
        pointsEarned
        confidence
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachSavedPlan = /* GraphQL */ `
  mutation CreateMicroCoachSavedPlan(
    $input: CreateMicroCoachSavedPlanInput!
    $condition: ModelMicroCoachSavedPlanConditionInput
  ) {
    createMicroCoachSavedPlan(input: $input, condition: $condition) {
      id
      classId
      sessionId
      items {
        id
        status
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachSavedPlan = /* GraphQL */ `
  mutation UpdateMicroCoachSavedPlan(
    $input: UpdateMicroCoachSavedPlanInput!
    $condition: ModelMicroCoachSavedPlanConditionInput
  ) {
    updateMicroCoachSavedPlan(input: $input, condition: $condition) {
      id
      classId
      sessionId
      items {
        id
        status
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachSavedPlan = /* GraphQL */ `
  mutation DeleteMicroCoachSavedPlan(
    $input: DeleteMicroCoachSavedPlanInput!
    $condition: ModelMicroCoachSavedPlanConditionInput
  ) {
    deleteMicroCoachSavedPlan(input: $input, condition: $condition) {
      id
      classId
      sessionId
      items {
        id
        status
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachMisconception = /* GraphQL */ `
  mutation CreateMicroCoachMisconception(
    $input: CreateMicroCoachMisconceptionInput!
    $condition: ModelMicroCoachMisconceptionConditionInput
  ) {
    createMicroCoachMisconception(input: $input, condition: $condition) {
      id
      sessionId
      classId
      activity {
        items {
          id
          misconceptionId
          sessionId
          classId
          activityType
          title
          isSelected
          selectLabel
          detailStatus
          routine
          durationMinutes
          durationLabel
          grouping {
            level
            label
            __typename
          }
          targets
          instructionalMove
          strategyTag
          phases
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      rank
      badge
      title
      titleCased
      shortLabel
      description
      consequence
      prevalence {
        level
        label
        studentsNeedingSupport
        studentsUnderstood
        studentsNoResponse
        totalAnalyzed
        supportSummaryLabel
        understoodSummaryLabel
        shortCountLabel
        __typename
      }
      detailStatus
      studentWork
      skillContext
      responseEvidence {
        questionNumber
        answers
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachMisconception = /* GraphQL */ `
  mutation UpdateMicroCoachMisconception(
    $input: UpdateMicroCoachMisconceptionInput!
    $condition: ModelMicroCoachMisconceptionConditionInput
  ) {
    updateMicroCoachMisconception(input: $input, condition: $condition) {
      id
      sessionId
      classId
      activity {
        items {
          id
          misconceptionId
          sessionId
          classId
          activityType
          title
          isSelected
          selectLabel
          detailStatus
          routine
          durationMinutes
          durationLabel
          grouping {
            level
            label
            __typename
          }
          targets
          instructionalMove
          strategyTag
          phases
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      rank
      badge
      title
      titleCased
      shortLabel
      description
      consequence
      prevalence {
        level
        label
        studentsNeedingSupport
        studentsUnderstood
        studentsNoResponse
        totalAnalyzed
        supportSummaryLabel
        understoodSummaryLabel
        shortCountLabel
        __typename
      }
      detailStatus
      studentWork
      skillContext
      responseEvidence {
        questionNumber
        answers
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachMisconception = /* GraphQL */ `
  mutation DeleteMicroCoachMisconception(
    $input: DeleteMicroCoachMisconceptionInput!
    $condition: ModelMicroCoachMisconceptionConditionInput
  ) {
    deleteMicroCoachMisconception(input: $input, condition: $condition) {
      id
      sessionId
      classId
      activity {
        items {
          id
          misconceptionId
          sessionId
          classId
          activityType
          title
          isSelected
          selectLabel
          detailStatus
          routine
          durationMinutes
          durationLabel
          grouping {
            level
            label
            __typename
          }
          targets
          instructionalMove
          strategyTag
          phases
          createdAt
          updatedAt
          __typename
        }
        nextToken
        __typename
      }
      rank
      badge
      title
      titleCased
      shortLabel
      description
      consequence
      prevalence {
        level
        label
        studentsNeedingSupport
        studentsUnderstood
        studentsNoResponse
        totalAnalyzed
        supportSummaryLabel
        understoodSummaryLabel
        shortCountLabel
        __typename
      }
      detailStatus
      studentWork
      skillContext
      responseEvidence {
        questionNumber
        answers
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachActivity = /* GraphQL */ `
  mutation CreateMicroCoachActivity(
    $input: CreateMicroCoachActivityInput!
    $condition: ModelMicroCoachActivityConditionInput
  ) {
    createMicroCoachActivity(input: $input, condition: $condition) {
      id
      misconceptionId
      sessionId
      classId
      activityType
      title
      isSelected
      selectLabel
      detailStatus
      routine
      durationMinutes
      durationLabel
      grouping {
        level
        label
        __typename
      }
      targets
      instructionalMove
      strategyTag
      phases
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachActivity = /* GraphQL */ `
  mutation UpdateMicroCoachActivity(
    $input: UpdateMicroCoachActivityInput!
    $condition: ModelMicroCoachActivityConditionInput
  ) {
    updateMicroCoachActivity(input: $input, condition: $condition) {
      id
      misconceptionId
      sessionId
      classId
      activityType
      title
      isSelected
      selectLabel
      detailStatus
      routine
      durationMinutes
      durationLabel
      grouping {
        level
        label
        __typename
      }
      targets
      instructionalMove
      strategyTag
      phases
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachActivity = /* GraphQL */ `
  mutation DeleteMicroCoachActivity(
    $input: DeleteMicroCoachActivityInput!
    $condition: ModelMicroCoachActivityConditionInput
  ) {
    deleteMicroCoachActivity(input: $input, condition: $condition) {
      id
      misconceptionId
      sessionId
      classId
      activityType
      title
      isSelected
      selectLabel
      detailStatus
      routine
      durationMinutes
      durationLabel
      grouping {
        level
        label
        __typename
      }
      targets
      instructionalMove
      strategyTag
      phases
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createContextData = /* GraphQL */ `
  mutation CreateContextData(
    $input: CreateContextDataInput!
    $condition: ModelContextDataConditionInput
  ) {
    createContextData(input: $input, condition: $condition) {
      id
      type
      title
      gradeLevel
      weekNumber
      ccssStandards
      assessmentCode
      isReference
      nextStepLesson {
        targetAssessmentCode
        targetQuestionNumbers
        topic
        targetProblem
        errorScenarios {
          studentLabel
          isCorrect
          approach
          reasoning
          __typename
        }
        phases {
          phaseName
          durationMinutes
          steps
          teacherPrompts
          __typename
        }
        keyTakeaways
        independentProblems
        exitTicket
        __typename
      }
      exemplarQuestions {
        questionNumber
        questionText
        ccssStandard
        correctAnswer
        pointValue
        answerChoices {
          label
          text
          __typename
        }
        misconceptions {
          description
          targetAnswer
          __typename
        }
        sourceNote
        __typename
      }
      strategy {
        name
        description
        steps
        applicableGrades
        applicableStandards
        examples
        __typename
      }
      walkthroughData {
        quarter
        schools {
          schoolCode
          rubricScores
          notes
          __typename
        }
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateContextData = /* GraphQL */ `
  mutation UpdateContextData(
    $input: UpdateContextDataInput!
    $condition: ModelContextDataConditionInput
  ) {
    updateContextData(input: $input, condition: $condition) {
      id
      type
      title
      gradeLevel
      weekNumber
      ccssStandards
      assessmentCode
      isReference
      nextStepLesson {
        targetAssessmentCode
        targetQuestionNumbers
        topic
        targetProblem
        errorScenarios {
          studentLabel
          isCorrect
          approach
          reasoning
          __typename
        }
        phases {
          phaseName
          durationMinutes
          steps
          teacherPrompts
          __typename
        }
        keyTakeaways
        independentProblems
        exitTicket
        __typename
      }
      exemplarQuestions {
        questionNumber
        questionText
        ccssStandard
        correctAnswer
        pointValue
        answerChoices {
          label
          text
          __typename
        }
        misconceptions {
          description
          targetAnswer
          __typename
        }
        sourceNote
        __typename
      }
      strategy {
        name
        description
        steps
        applicableGrades
        applicableStandards
        examples
        __typename
      }
      walkthroughData {
        quarter
        schools {
          schoolCode
          rubricScores
          notes
          __typename
        }
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteContextData = /* GraphQL */ `
  mutation DeleteContextData(
    $input: DeleteContextDataInput!
    $condition: ModelContextDataConditionInput
  ) {
    deleteContextData(input: $input, condition: $condition) {
      id
      type
      title
      gradeLevel
      weekNumber
      ccssStandards
      assessmentCode
      isReference
      nextStepLesson {
        targetAssessmentCode
        targetQuestionNumbers
        topic
        targetProblem
        errorScenarios {
          studentLabel
          isCorrect
          approach
          reasoning
          __typename
        }
        phases {
          phaseName
          durationMinutes
          steps
          teacherPrompts
          __typename
        }
        keyTakeaways
        independentProblems
        exitTicket
        __typename
      }
      exemplarQuestions {
        questionNumber
        questionText
        ccssStandard
        correctAnswer
        pointValue
        answerChoices {
          label
          text
          __typename
        }
        misconceptions {
          description
          targetAnswer
          __typename
        }
        sourceNote
        __typename
      }
      strategy {
        name
        description
        steps
        applicableGrades
        applicableStandards
        examples
        __typename
      }
      walkthroughData {
        quarter
        schools {
          schoolCode
          rubricScores
          notes
          __typename
        }
        __typename
      }
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const createMicroCoachPipelineRun = /* GraphQL */ `
  mutation CreateMicroCoachPipelineRun(
    $input: CreateMicroCoachPipelineRunInput!
    $condition: ModelMicroCoachPipelineRunConditionInput
  ) {
    createMicroCoachPipelineRun(input: $input, condition: $condition) {
      id
      classroomName
      sessionLabel
      condition
      version
      gitSha
      amplifyEnv
      startedAt
      misconceptionCount
      manifest
      output
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const updateMicroCoachPipelineRun = /* GraphQL */ `
  mutation UpdateMicroCoachPipelineRun(
    $input: UpdateMicroCoachPipelineRunInput!
    $condition: ModelMicroCoachPipelineRunConditionInput
  ) {
    updateMicroCoachPipelineRun(input: $input, condition: $condition) {
      id
      classroomName
      sessionLabel
      condition
      version
      gitSha
      amplifyEnv
      startedAt
      misconceptionCount
      manifest
      output
      createdAt
      updatedAt
      __typename
    }
  }
`;
export const deleteMicroCoachPipelineRun = /* GraphQL */ `
  mutation DeleteMicroCoachPipelineRun(
    $input: DeleteMicroCoachPipelineRunInput!
    $condition: ModelMicroCoachPipelineRunConditionInput
  ) {
    deleteMicroCoachPipelineRun(input: $input, condition: $condition) {
      id
      classroomName
      sessionLabel
      condition
      version
      gitSha
      amplifyEnv
      startedAt
      misconceptionCount
      manifest
      output
      createdAt
      updatedAt
      __typename
    }
  }
`;
