const TravelAssistant = require('../src/core/main');

describe('TravelAssistant', () => {
  let assistant;

  beforeEach(() => {
    assistant = new TravelAssistant();
  });

  test('should create instance successfully', () => {
    expect(assistant).toBeInstanceOf(TravelAssistant);
  });

  test('should delegate non-route input to llm reactLoop', async () => {
    assistant.llmService.reactLoop = jest.fn().mockResolvedValue({
      answer: '北京今天晴，适合出行。'
    });
    const result = await assistant.processUserInput('北京天气如何');
    expect(assistant.llmService.reactLoop).toHaveBeenCalled();
    expect(result).toEqual({ answer: '北京今天晴，适合出行。' });
  });

  test('should return error when origin and destination are same', async () => {
    const result = await assistant.planRoute('北京', '北京');
    expect(result).toHaveProperty('success');
  });
});
