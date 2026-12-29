import {
  PESTO_GITHUB_URL,
  PESTO_ISSUES_URL,
  PESTO_TECH_STACK
} from '@/libs/about'
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  Link,
  SimpleGrid,
  Stack,
  Text
} from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import {
  HiOutlineArrowUpRight,
  HiOutlineChatBubbleLeftRight,
  HiOutlineCodeBracket,
  HiOutlineDocumentDuplicate,
  HiOutlineFingerPrint
} from 'react-icons/hi2'
import { BasilHeroMark } from './BasilHeroMark'

type Props = {
  blogUrl: string
}

function GitHubMark() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z"
      />
    </svg>
  )
}

const FEATURES = [
  { key: 'gist', icon: HiOutlineDocumentDuplicate },
  { key: 'highlight', icon: HiOutlineCodeBracket },
  { key: 'comments', icon: HiOutlineChatBubbleLeftRight },
  { key: 'auth', icon: HiOutlineFingerPrint }
] as const

export function AboutView({ blogUrl }: Props) {
  const tApp = useTranslations('app')
  const t = useTranslations('about')
  const brandName = tApp('name')

  return (
    <Box mx="auto" w="full" maxW="52rem" py={{ base: 2, sm: 5 }}>
      {/* 1. Minimal Hero */}
      <Box
        as="section"
        aria-labelledby="about-hero-title"
        pb={{ base: 7, sm: 9 }}
        borderBottomWidth="1px"
        borderColor="border"
      >
        <Flex align="center" gap="3.5">
          <BasilHeroMark label={brandName} />
          <Heading
            id="about-hero-title"
            as="h1"
            fontSize={{ base: '2xl', sm: '3xl' }}
            fontWeight="bold"
            letterSpacing="-0.025em"
            lineHeight="1.2"
            color="fg"
          >
            {brandName}
          </Heading>
        </Flex>

        <Text
          mt="3.5"
          maxW="38rem"
          fontSize={{ base: 'sm', sm: 'md' }}
          lineHeight="1.65"
          color="fg.muted"
        >
          {t('hero.description')}
        </Text>

        <Flex mt="5" wrap="wrap" align="center" gap="2.5">
          <Button
            asChild
            colorPalette="teal"
            variant="solid"
            size="md"
            rounded="lg"
            px="4"
          >
            <a href={blogUrl} target="_blank" rel="noopener noreferrer">
              <span>{t('hero.visitBlog')}</span>
              <HiOutlineArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </Button>

          <Button
            asChild
            colorPalette="gray"
            variant="outline"
            size="md"
            rounded="lg"
            px="4"
          >
            <a
              href={PESTO_GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <GitHubMark />
              <span>{t('hero.github')}</span>
            </a>
          </Button>
        </Flex>
      </Box>

      {/* 2. Core Capabilities 2x2 */}
      <Box as="section" aria-labelledby="about-features-heading" pt="8">
        <Heading
          id="about-features-heading"
          as="h2"
          fontSize="xs"
          fontWeight="semibold"
          letterSpacing="0.01em"
          color="fg.muted"
          mb="3.5"
        >
          {t('features.heading')}
        </Heading>

        <SimpleGrid columns={{ base: 1, sm: 2 }} gap={{ base: 3.5, sm: 4 }}>
          {FEATURES.map(({ key, icon: Icon }) => (
            <Stack
              key={key}
              as="article"
              gap="2.5"
              minW="0"
              p={{ base: 4, sm: 5 }}
              rounded="xl"
              bg="bg.panel"
              borderWidth="1px"
              borderColor="border"
              transition="border-color 160ms ease"
              _hover={{ borderColor: 'border.emphasized' }}
            >
              <Flex align="center" gap="2.5" minW="0">
                <Flex
                  align="center"
                  justify="center"
                  boxSize="8"
                  rounded="lg"
                  bg="teal.subtle"
                  color="teal.fg"
                  flexShrink={0}
                  aria-hidden="true"
                >
                  <Icon className="h-[18px] w-[18px]" />
                </Flex>
                <Heading
                  as="h3"
                  fontSize="sm"
                  fontWeight="semibold"
                  lineHeight="1.35"
                  color="fg"
                >
                  {t(`features.${key}.title`)}
                </Heading>
              </Flex>

              <Text fontSize="sm" lineHeight="1.6" color="fg.muted">
                {t(`features.${key}.description`)}
              </Text>
            </Stack>
          ))}
        </SimpleGrid>
      </Box>

      {/* 3. Open Source & Stack */}
      <Box as="section" aria-labelledby="about-oss-heading" pt="8">
        <Heading
          id="about-oss-heading"
          as="h2"
          fontSize="xs"
          fontWeight="semibold"
          letterSpacing="0.01em"
          color="fg.muted"
          mb="3.5"
        >
          {t('openSource.heading')}
        </Heading>

        <Box
          rounded="xl"
          bg="bg.panel"
          borderWidth="1px"
          borderColor="border"
          overflow="hidden"
        >
          <Stack gap="3.5" p={{ base: 4, sm: 5 }}>
            <Flex align="center" wrap="wrap" gap="2">
              <Link
                href={PESTO_GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                display="inline-flex"
                alignItems="center"
                gap="1.5"
                fontFamily="mono"
                fontSize="sm"
                fontWeight="semibold"
                color="fg"
                _hover={{ color: 'teal.fg', textDecoration: 'none' }}
              >
                <GitHubMark />
                <span>greenhat616/pesto</span>
              </Link>
              <Badge
                variant="subtle"
                colorPalette="gray"
                size="sm"
                rounded="md"
                fontFamily="mono"
                borderWidth="1px"
                borderColor="border"
              >
                MIT
              </Badge>
            </Flex>

            <Text fontSize="sm" lineHeight="1.55" color="fg.muted">
              {t('openSource.note')}
            </Text>

            <Flex as="ul" wrap="wrap" gap="2" listStyleType="none" m="0" p="0">
              {PESTO_TECH_STACK.map((tech) => (
                <Box as="li" key={tech}>
                  <Badge
                    variant="subtle"
                    colorPalette="gray"
                    size="md"
                    rounded="md"
                    px="2.5"
                    py="0.5"
                    fontSize="xs"
                    fontWeight="medium"
                    color="fg"
                    borderWidth="1px"
                    borderColor="border"
                  >
                    {tech}
                  </Badge>
                </Box>
              ))}
            </Flex>
          </Stack>

          <Flex
            wrap="wrap"
            align="center"
            justify="space-between"
            gap={{ base: 2, sm: 4 }}
            px={{ base: 4, sm: 5 }}
            py="3"
            borderTopWidth="1px"
            borderColor="border"
            bg="bg.subtle"
            fontSize="xs"
            color="fg.muted"
          >
            <Text lineHeight="1.5">{t('openSource.credits')}</Text>

            <Flex align="center" gap="4" flexShrink={0}>
              <Link
                href={PESTO_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                display="inline-flex"
                alignItems="center"
                gap="1"
                fontWeight="medium"
                color="fg.muted"
                _hover={{ color: 'teal.fg', textDecoration: 'none' }}
              >
                <span>{t('openSource.issues')}</span>
                <HiOutlineArrowUpRight
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
              </Link>
              <Link
                href={PESTO_GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                display="inline-flex"
                alignItems="center"
                gap="1"
                fontWeight="medium"
                color="fg.muted"
                _hover={{ color: 'teal.fg', textDecoration: 'none' }}
              >
                <span>{t('openSource.source')}</span>
                <HiOutlineArrowUpRight
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
              </Link>
            </Flex>
          </Flex>
        </Box>
      </Box>
    </Box>
  )
}
