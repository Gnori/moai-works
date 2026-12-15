[홈](../README.md) › [설계](00-key-decisions.md) › 프로젝트

# 프로젝트 — 공개 범위 · 프로젝트 역할 · 판정 · 화면

프로젝트는 워크스페이스 안에 여러 개 있는 **일감 묶음이자 권한 경계**다. 2026-11-24 부터 일감은 워크스페이스 아래에 있고 프로젝트는 일감의 속성이다(꼭 하나, 옮길 수 있다 — Redmine 의 Project 칸, [ADR-030](00-key-decisions.md#adr-030)). 권한 경계는 그대로 그 일감의 지금 프로젝트다. moai-wiki 의 **위키**와 같은 자리이고, 표 · 판정 · API · 화면을 위키와 한 줄씩 맞춘다([ADR-002](00-key-decisions.md#adr-002) · [ADR-005](00-key-decisions.md#adr-005) · [ADR-006](00-key-decisions.md#adr-006)). 계정 · 워크스페이스 · 역할의 바탕은 [워크스페이스 설계](03-workspace-identity.md), 표의 DDL 은 [데이터 모델 §5](02-data-model.md#dm-project), 프로젝트 안의 일감은 [일감 설계](05-issue.md)에 있다.

> 요구사항: [FR-PRJ-001](../requirements/02-project.md#fr-prj-001) 만들기 · [002](../requirements/02-project.md#fr-prj-002) 목록 · [003](../requirements/02-project.md#fr-prj-003) 설정 · [004](../requirements/02-project.md#fr-prj-004) 보관 · 복원 · [005](../requirements/02-project.md#fr-prj-005) 삭제 · [006](../requirements/02-project.md#fr-prj-006) 공개 범위와 독자 판정 · [007](../requirements/02-project.md#fr-prj-007) 프로젝트 역할 · [008](../requirements/02-project.md#fr-prj-008) 역할의 정본 · [009](../requirements/02-project.md#fr-prj-009) 기본 프로젝트 · [010](../requirements/02-project.md#fr-prj-010) 화면 · [011](../requirements/02-project.md#fr-prj-011) 감사 · [012](../requirements/02-project.md#fr-prj-012) 모듈 · [013](../requirements/02-project.md#fr-prj-013) 에이전트 멤버

**바로가기:** [원칙](#pj-principles) · [프로젝트](#pj-model) · [key](#pj-key) · [상태](#pj-status) · [판정](#pj-read) · [`@ProjectApi`](#pj-access) · [오류](#pj-errors) · [프로젝트 역할](#pj-roles) · [Keycloak](#pj-keycloak) · [기본 프로젝트](#pj-default) · [REST](#pj-api) · [모듈](#pj-modules) · [에이전트 멤버](#pj-agents) · [감사](#pj-audit) · [화면](#pj-screens) · [시험](#pj-tests) · [moai-wiki 대응](#pj-diff)


> **구현 상태 (2026-11-22)** — 만든 것: 프로젝트 표 · `@ProjectApi` · 판정 · 만들기 · 목록 · 상세(`issueCount` · `myRoles` · `myPermissions` · `myActions`) · 설정 · 보관 · 복원 · 삭제 · 내 프로젝트 · 프로젝트 역할(Keycloak 그룹 먼저 · 사본 · 권한 상승 방지 · 워크스페이스를 나가면 사본 삭제) · 화면. **아직(계획):** `GET …/people`(화면은 지금 워크스페이스 멤버 목록을 쓰고 서버가 비독자를 거절한다) · 역할 목록의 `grantedBy` · `grantedAt` · 프로젝트를 지울 때 Keycloak 그룹과 사본 정리 · 대사.

---

<a id="pj-principles"></a>
## 1. 원칙

| 원칙 | 내용 |
|---|---|
| 판정은 api 한 곳 | 화면 · BFF · MCP 도구는 판정하지 않는다. 화면은 숨기기만 한다([ADR-004](00-key-decisions.md#adr-004)) |
| 읽기 경계는 프로젝트 | 프로젝트의 독자는 그 프로젝트의 일감을 모두 읽는다. **일감마다 읽기를 좁히지 않는다**(비공개 일감 없음). 좁혀야 하면 지정 멤버 프로젝트(`RESTRICTED`)를 따로 만든다 — moai-wiki 가 페이지마다 읽기를 좁히지 않는 것과 같은 이유다(목록 · 하위 · 연결 · 검색 · MCP 마다 거름이 필요해져 새는 길이 많다) |
| 권한은 합친다 | 프로젝트 권한 = 워크스페이스 역할의 권한 ∪ 그 프로젝트의 프로젝트 역할 권한 |
| 모르면 404, 보이면 403 | 볼 수 없는 프로젝트는 없는 것과 똑같이 404 다. 볼 수는 있지만 할 수 없으면 403 이다 |
| moai-wiki 와 같은 모양 | 위키(`wiki` · `WikiAccessService` · `@WikiApi` · `WikiContext` · `WikisPage` …)의 자리에 프로젝트를 둔다. 다른 점은 [§10](#pj-diff) |

---

<a id="pj-model"></a>
## 2. 프로젝트

| 필드 | 뜻 | 규칙 |
|---|---|---|
| `key` | 주소 이름(`/w/{ws}/projects/{key}`, MCP 도구 입력) | [§2.1](#pj-key). 만든 뒤 바꾸지 않는다 |
| `name` | 이름 | 1~100자, 앞뒤 공백 제거. 정렬은 `COLLATE "C"`(가나다순) |
| `description` | 설명 | 1,000자까지, 비우면 NULL |
| `visibility` | 공개 범위 | `WORKSPACE`(기본 — 멤버 전원이 독자) · `RESTRICTED`(프로젝트 역할을 받은 멤버 + 소유자 · 관리자) |
| `status` | 상태 | [§2.2](#pj-status) |
| ~~`issue_seq`~~ | ~~마지막으로 준 일감 번호~~ | V23(2026-11-24)이 지웠다 — 일감 번호는 워크스페이스 순번(`workspace.issue_seq`)이다([일감 설계 §4](05-issue.md#is-number)) |
| `settings` | 프로젝트 설정 | jsonb, 지금은 비어 있다(나중 후보 기능의 자리) |
| `created_by` · `created_at` · `updated_at` · `archived_at` · `deleted_at` · `row_version` | | |

DDL 은 [데이터 모델 §5.1](02-data-model.md#dm-project). moai-wiki `wiki` 의 `root_create` · `max_security_level` · `language` 와 상태 `PAUSED` · `BLOCKED` 는 페이지 · 에이전트 전용이라 없다.

<a id="pj-key"></a>
### 2.1 key

| 규칙 | 내용 | 어기면 |
|---|---|---|
| 모양 | `^[a-z][a-z0-9-]{0,30}[a-z0-9]$` — 2~32자, 영문 소문자로 시작, 소문자 · 숫자 · 하이픈, 하이픈으로 끝나지 않음 | 400 `INVALID_PROJECT_KEY` |
| 예약어 | `new` · `archive` · `archived` · `settings` (화면 주소와 부딪힌다) | 400 `RESERVED_PROJECT_KEY` |
| 고유 | 워크스페이스 안에서 지우지 않은 프로젝트끼리 고유. 지운 프로젝트의 key 는 바로 다시 쓸 수 있다(부분 고유 인덱스). 동시에 같은 key 로 만들면 인덱스가 하나만 통과시킨다 | 409 `PROJECT_KEY_TAKEN` |
| 바꾸기 | 하지 않는다 — 주소 · MCP 입력 · 사람의 기억에 들어간다 | — |

화면은 이름에서 key 를 제안한다(moai-wiki `wiki-key.ts` 와 같은 규칙 검사를 `project-key.ts` 로). 판정은 api 가 다시 한다.

<a id="pj-status"></a>
### 2.2 상태

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: 만들기 (project.create)
    ACTIVE --> ARCHIVED: 보관 (project.delete)
    ARCHIVED --> ACTIVE: 복원 (project.delete)
    ARCHIVED --> DELETED: 삭제 (project.delete · ?confirm=key)
```

| 상태 | 누가 보나 | 할 수 있는 일 |
|---|---|---|
| `ACTIVE` | 독자 | 권한대로 |
| `ARCHIVED` | `project.manage` 또는 `project.delete` 가 있는 독자만(목록의 보관 탭). 그 밖에는 404 | **읽기 전용** — 설정 고치기 · 프로젝트 역할 · 복원 · 삭제만. 일감 만들기 · 고치기 · 댓글 · 지우기 · 연결은 409 `PROJECT_NOT_WRITABLE`. MCP 에는 보이지 않는다 |
| `DELETED` | 아무도(404) | 없음. 행은 남는다(소프트 삭제). 영구 삭제는 보존 규칙으로 따로 한다(나중) |

- 삭제는 **보관한 프로젝트만**, `?confirm=<key>` 로 key 를 다시 넣어야 한다(이중 확인). 다르면 400 `CONFIRM_MISMATCH`, 보관하지 않았으면 409 `PROJECT_NOT_ARCHIVED`. 이미 보관했는데 보관하면 409 `PROJECT_ALREADY_ARCHIVED`.
- 삭제하면 Keycloak 그룹 `/projects/<id>` 를 하위째 지우고 바인딩을 지운다(멱등, [§4.2](#pj-keycloak)). 일감 · 이력 · 연결 행은 그대로 둔다(프로젝트가 404 라 닿을 길이 없다).
- 지운 프로젝트는 MCP 엔드포인트의 대상에서 빠진다. 대상이 하나도 남지 않은 엔드포인트는 `DISABLED` 로 바꾼다(4단계, [MCP 설계 §4](06-mcp.md#mc-endpoint)).
- 화면은 지우기 전에 영향(일감 수)을 보이고 key 입력을 받는다.
- moai-wiki 의 위키 보관 · 복원 · 삭제와 같다(`WikiService.archive` · `restore` · `delete`).

### 2.3 공개 범위 바꾸기

- `project.manage` 로 `PATCH` 에서 바꾼다. 다음 요청부터 반영된다(판정은 요청마다 사본으로 한다).
- `WORKSPACE` → `RESTRICTED` 로 바꾸면 프로젝트 역할이 없는 멤버(소유자 · 관리자 빼고)는 바로 404 다. 그들이 관리자 · 담당자인 일감은 그대로 두고 "떠난 멤버"(`active: false`)로 보인다([일감 설계 §6](05-issue.md#is-people)). 고친 사람도 독자가 아니게 될 수 있다 — 고친 결과는 돌려주되 다음 요청부터 404 다(moai-wiki `WikiService.update` 와 같다). 화면은 바꾸기 전에 이것을 알린다.
- MCP 엔드포인트는 `RESTRICTED` 프로젝트도 대상으로 둘 수 있다. MCP 키는 늘 주인의 권한 안에서만 일하므로, 그 프로젝트는 주인이 독자인 키에만 보인다. 대상이던 프로젝트가 `RESTRICTED` 가 되면 독자가 아닌 주인의 키에서는 다음 호출부터 빠진다(호출 때 판정, [MCP 설계 §7](06-mcp.md#mc-authz)). 사람 권한을 넘어 읽던 서비스 키 · 서비스 읽기 방식은 없앴다([ADR-024](00-key-decisions.md#adr-024)).

---

<a id="pj-read"></a>
## 3. 판정

moai-wiki `WikiAccessService` 와 같은 식이다.

```
독자(사람, 프로젝트)      = 워크스페이스 활성 멤버
                          ∧ ( 프로젝트.공개 범위 = WORKSPACE
                              ∨ 역할 key owner · admin 을 가짐
                              ∨ 그 프로젝트의 프로젝트 역할을 하나라도 가짐 )
프로젝트 권한(사람, 프로젝트) = 워크스페이스 역할의 권한 ∪ 그 프로젝트의 프로젝트 역할들의 권한
보이는가(사람, 프로젝트)    = 독자 ∧ 상태 ≠ DELETED ∧ ( 상태 = ACTIVE ∨ project.manage ∨ project.delete )
허용(사람, 프로젝트, 코드)  = 보이는가 ∧ 코드 ∈ 프로젝트 권한
```

```mermaid
flowchart TD
    R["요청 /workspaces/{ws}/projects/{project}/…"] --> U{"계정 활성인가"}
    U -->|아니오| F0["403 ACCOUNT_NOT_ACTIVE"]
    U --> M{"워크스페이스의<br/>활성 멤버인가"}
    M -->|아니오| N1["404 WORKSPACE_NOT_FOUND"]
    M --> V{"프로젝트가 있고 · 독자이고 ·<br/>열려 있거나 관리 권한이 있나"}
    V -->|아니오| N2["404 PROJECT_NOT_FOUND"]
    V --> C{"권한 코드가 있나<br/>워크스페이스 역할 ∪ 프로젝트 역할"}
    C -->|없음| F1["403 PERMISSION_REQUIRED"]
    C --> S{"서비스 규칙<br/>보관 · 일감 상태 · 관리자 바꾸기 …"}
    S -->|막힘| F2["409 · 403 · 400"]
    S --> OK["허용"]
```

| 사람 | `WORKSPACE` 프로젝트 | `RESTRICTED` 프로젝트 (역할 없음) | `RESTRICTED` 프로젝트 (project-editor) |
|---|---|---|---|
| 소유자 · 관리자 | 전부 | 전부 | 전부 |
| 큐레이터 | 보기 · 댓글 · 만들기 · 고치기 · 관리자 바꾸기 | 404 | 보기 · 댓글 · 만들기 · 고치기 · 관리자 바꾸기(큐레이터 코드 ∪ 편집자 코드) |
| 멤버 | 보기 · 댓글 | 404 | 보기 · 댓글 · 만들기 · 고치기 |
| 멤버가 아님 · 멤버십 정지 | 404(워크스페이스) | 404 | 404 |

<a id="pj-access"></a>
### 3.1 `@ProjectApi` · `ProjectContext` · `ProjectAccessService`

moai-wiki 의 `@WikiApi` · `WikiContext` · `WikiAccessService` 를 이름만 바꿔 옮긴다. 프로젝트의 일감 목록 · 만들기 · 유형도 `@ProjectApi` 다.

**`@IssueApi` (2026-11-24, [ADR-030](00-key-decisions.md#adr-030))** — 일감 하나(번호)의 API 는 정식 주소 `/workspaces/{workspace}/issues/{number}` 에 있고 `@IssueApi(코드)` 로 판정한다. 경로에 `{workspace}` 와 `{number}` 가 있어야 한다(기동 때 확인). `IssueLocator` 가 워크스페이스 번호로 일감을 찾아 **그 일감의 지금 프로젝트**로 `ProjectAccessService` 판정을 그대로 한다 — 워크스페이스 멤버가 아니면 404 `WORKSPACE_NOT_FOUND`, 일감이 없거나 · 지웠거나 · 그 프로젝트의 독자가 아니거나 · 보관됐는데 관리 권한이 없으면 404 `ISSUE_NOT_FOUND`(일감이 있는지 · 어느 프로젝트인지 숨긴다), 독자인데 코드가 없으면 403 `PERMISSION_REQUIRED`. 통과하면 컨트롤러는 그 프로젝트의 `ProjectContext` 를 받는다. MCP 의 번호 도구(`McpScope.issue`)와 첨부 티켓 쓰기도 같은 `IssueLocator` 를 쓴다.

```java
/**
 * 프로젝트 하나 안의 일. 경로에 {workspace}(워크스페이스 주소)와 {project}(프로젝트 key)가 있어야 한다(기동 때 확인).
 *  - 워크스페이스 멤버가 아니면 404 WORKSPACE_NOT_FOUND
 *  - 프로젝트가 없거나 · 독자가 아니거나 · 보관됐는데 관리 권한이 없으면 404 PROJECT_NOT_FOUND (존재를 숨긴다)
 *  - 보이지만 value() 권한이 없으면 403 PERMISSION_REQUIRED
 * 권한은 워크스페이스 역할의 권한과 그 프로젝트의 프로젝트 역할 권한을 합친 것이다.
 * 통과하면 컨트롤러 인자로 ProjectContext 를 받는다.
 */
@Retention(RUNTIME) @Target(METHOD)
public @interface ProjectApi {
  Permission value();
}

/** @ProjectApi 를 통과한 요청의 프로젝트 문맥 — 요청마다 한 번만 계산한다. */
public record ProjectContext(WorkspaceContext workspace, Project project, Set<ProjectRole> roles,
    Set<Permission> permissions) {
  public boolean has(Permission p) { return permissions.contains(p); }
  public UUID userId() { return workspace.userId(); }
  public UUID workspaceId() { return workspace.workspaceId(); }
  public UUID projectId() { return project.getId(); }
}

@Service
public class ProjectAccessService {
  /** 보이면 문맥, 아니면 empty (호출자는 404 로 숨긴다). */
  public Optional<ProjectContext> contextFor(WorkspaceContext ws, String key);
  public Optional<ProjectContext> contextFor(WorkspaceContext ws, Project project);
  /** 독자인가 — WORKSPACE ∨ owner · admin ∨ 프로젝트 역할 */
  public boolean isReader(WorkspaceContext ws, Project project, Set<ProjectRole> roles);
  /** 그 프로젝트에서 가진 권한 = 워크스페이스 역할 ∪ 프로젝트 역할 */
  public Set<Permission> permissionsIn(WorkspaceContext ws, Set<ProjectRole> roles);
  /** 보관한 프로젝트를 볼 수 있는가 — project.manage ∨ project.delete */
  public static boolean canManage(ProjectContext ctx);
}
```

- `AccessInterceptor` 에 `case ProjectApi p -> …` 를 더한다(`WikiApi` 줄과 같다). `AccessContractVerifier` 는 `@ProjectApi` 경로에 `{workspace}` · `{project}` 가 없으면 기동을 멈춘다.
- 프로젝트 역할은 `project_role_binding` 에서 (프로젝트, 사람)으로 한 번 읽는다(PK 색인). 목록처럼 여러 프로젝트를 볼 때는 그 워크스페이스의 내 바인딩을 한 번에 읽는다(`WHERE user_id = :me AND project_id IN (…)`).
- MCP 도구는 어노테이션 없이 같은 `ProjectAccessService.contextFor` 를 부르고, 결과를 엔드포인트 범위로 더 좁힌다([MCP 설계 §7](06-mcp.md#mc-authz)).

<a id="pj-errors"></a>
### 3.2 오류

| code | HTTP | 뜻 |
|---|---|---|
| `WORKSPACE_NOT_FOUND` | 404 | 워크스페이스 멤버가 아니다(지금 코드) |
| `PROJECT_NOT_FOUND` | 404 | 프로젝트가 없다 · 독자가 아니다 · 보관됐는데 관리 권한이 없다 — 셋을 가리지 않는다 |
| `PERMISSION_REQUIRED` | 403 | 보이지만 권한 코드가 없다(지금 코드와 같은 code) |
| `INVALID_PROJECT_KEY` · `RESERVED_PROJECT_KEY` | 400 | key 모양 · 예약어([§2.1](#pj-key)) |
| `PROJECT_KEY_TAKEN` | 409 | 같은 key 의 프로젝트가 있다 |
| `PROJECT_ALREADY_ARCHIVED` · `PROJECT_NOT_ARCHIVED` | 409 | 보관 · 복원 · 삭제의 상태 규칙 |
| `PROJECT_NOT_WRITABLE` | 409 | 보관한 프로젝트에 일감 쓰기 |
| `CONFIRM_MISMATCH` | 400 | 삭제 확인 key 가 다르다 |
| `UNKNOWN_PROJECT_ROLE` | 400 | 없는 프로젝트 역할 key |
| `MEMBER_NOT_FOUND` | 404 | 프로젝트 역할을 줄 사람이 워크스페이스 활성 멤버가 아니다 |
| `ESCALATION_DENIED` | 403 | 자기가 그 프로젝트에서 갖지 않은 코드를 담은 역할을 주거나 빼려 했다(지금 코드와 같은 code) |

오류 본문은 RFC 9457(problem+json)이고 지금 `ApiExceptionHandler` 를 쓴다.

---

<a id="pj-roles"></a>
## 4. 프로젝트 역할

moai-wiki 설계 15 §4.3 의 위키 역할과 같은 모양이다. 역할은 아래 역할을 포함한다(관리자 ⊃ 큐레이터 ⊃ 편집자 ⊃ 독자).

> **워크스페이스 소유자는 모든 프로젝트의 프로젝트 관리자다**(2026-11-22 사용자: "오너는 프로젝트에 무조건 멤버로 추가해"). 받은 역할(Keycloak 그룹 · 사본)이 없어도 판정(`ProjectAccessService.rolesOf`)과 멤버 목록(`workspaceOwner: true`)에 늘 들어 있다 — 저장하지 않고 소유자 역할에서 나온다. 소유자의 프로젝트 역할을 바꾸거나 빼면 409 `WORKSPACE_OWNER_FIXED`. 소유자가 되면 바로 들어가고, 소유자에서 빠지면 바로 빠진다.

| 역할 | 이름 | Keycloak 조직 그룹 | 그 프로젝트에서 받는 코드 | moai-wiki |
|---|---|---|---|---|
| `project-reader` | 프로젝트 독자 | `/projects/<project id>/project-reader` | `issue.read` · `issue.comment` | `wiki-reader` |
| `project-editor` | 프로젝트 편집자 | `/projects/<project id>/project-editor` | 독자 + `issue.create` · `issue.edit` | `wiki-editor` |
| `project-curator` | 프로젝트 큐레이터 | `/projects/<project id>/project-curator` | 편집자 + `issue.manager.assign` | `wiki-curator` |
| `project-admin` | 프로젝트 관리자 | `/projects/<project id>/project-admin` | 큐레이터 + `issue.delete` · `project.manage` | `wiki-admin` |

**워크스페이스 역할과 합친 결과** (그 프로젝트의 독자일 때)

| 코드 | owner · admin | curator | member | + project-reader | + project-editor | + project-curator | + project-admin |
|---|---|---|---|---|---|---|---|
| `issue.read` · `issue.comment` | ○ | ○ | ○ | ○ | ○ | ○ | ○ |
| `issue.create` · `issue.edit` | ○ | ○ | — | — | ○ | ○ | ○ |
| `issue.manager.assign` | ○ | ○ | — | — | — | ○ | ○ |
| `issue.delete` | ○ | — | — | — | — | — | ○ |
| `project.manage` | ○ | — | — | — | — | — | ○ |
| `project.delete` | ○ | — | — | — | — | — | — |

("+ 역할" 칸은 멤버가 그 역할을 받았을 때다. `project.create` 는 워크스페이스 코드라 프로젝트 역할에 없다. `project.delete` 는 워크스페이스 소유자 · 관리자만 가진다 — 프로젝트 관리자는 보관 · 삭제를 못 한다.)

### 4.1 규칙

| 규칙 | 내용 |
|---|---|
| 고정 | 역할은 넷으로 고정이다. 사용자 정의 프로젝트 역할은 없다. 역할 → 코드는 api 의 `ProjectRole` 열거형이 갖는다(포함 관계는 단위 테스트로 지킨다) |
| 여러 개 | 한 사람이 한 프로젝트에서 역할을 여러 개 가질 수 있다(PK `(project_id, user_id, role)`). 권한은 합친다. 화면은 가장 높은 역할을 앞에 보인다 |
| 받는 사람 | 그 워크스페이스의 **활성 멤버**만. 아니면 404 `MEMBER_NOT_FOUND`. 없는 역할 key 는 400 `UNKNOWN_PROJECT_ROLE` |
| 주고 빼는 사람 | 그 프로젝트에서 `project.manage` 를 가진 사람 — 워크스페이스 소유자 · 관리자, 또는 그 프로젝트의 `project-admin` |
| 권한 상승 방지 | 더하거나 빼는 역할마다, 그 역할의 코드를 주는 사람이 **그 프로젝트에서 모두** 가져야 한다. 아니면 403 `ESCALATION_DENIED` (워크스페이스 역할의 규칙과 같다 — [워크스페이스 설계 §10.4](03-workspace-identity.md#ws-membership)) |
| 바꾸는 방식 | `PUT /roles/{userId}` 에 그 사람의 역할 목록 전체를 보낸다. 빈 목록 = 모두 뺌. 지금과 같으면 아무것도 하지 않는다(감사도 없음) |
| 독자와의 관계 | 역할이 하나라도 있으면 `RESTRICTED` 프로젝트의 독자다. 역할을 모두 빼면 다음 요청부터 404 다 |
| 멤버가 떠남 | 제거 · 탈퇴하면 그 워크스페이스 모든 프로젝트의 역할을 함께 뺀다(그룹 · 바인딩, [워크스페이스 설계 §10.3](03-workspace-identity.md#ws-membership)) |
| 보관한 프로젝트 | 관리 권한이 있으면 역할을 바꿀 수 있다 |

<a id="pj-keycloak"></a>
### 4.2 Keycloak — 정본과 이중 쓰기

| moai-works | Keycloak | 비고 |
|---|---|---|
| 프로젝트 | 없음 (api DB `project` 가 정본) | |
| 프로젝트 묶음 그룹 | 조직 그룹 `/projects` · `/projects/<project id>` | 그 프로젝트에 처음 역할을 줄 때 만든다 |
| 프로젝트 역할 | 조직 그룹 `/projects/<project id>/<role>` 가입 | **정본.** api 사본은 `project_role_binding`(`keycloak_group_id` 에 그룹 id) |
| 역할의 권한 코드 | **매핑하지 않는다** | 역할이 고정이라 `ProjectRole` 이 갖는다. 그룹에 클라이언트 역할을 매핑하면 Keycloak 에서 워크스페이스 전체 권한처럼 보여 헷갈린다. moai-wiki 가 위키 역할을 만들 때도 같게 한다 |

- 그룹 이름에 key 가 아니라 **프로젝트 id** 를 쓴다(지운 뒤 같은 key 를 다시 쓸 때 옛 그룹과 섞이지 않게 — moai-wiki 도 위키 id 다).
- 쓰기는 지금 코드의 이중 쓰기(`keycloak_operation`, [워크스페이스 설계 §6.3](03-workspace-identity.md#ws-sor))를 그대로 쓴다.

```
PUT /workspaces/{ws}/projects/{project}/roles/{userId}  { "roles": ["project-editor"] }

0. 판정: @ProjectApi(project.manage) → 받는 사람이 활성 멤버인가 → 더할 · 뺄 역할 계산 → 권한 상승 방지
1. api DB  : keycloak_operation PENDING (멱등 키 project-roles:{project id}:{user id}:{바꾼 뒤 역할 목록})   ┐ 트랜잭션 ①
2. Keycloak: /projects · /projects/<id> · /projects/<id>/<role> 그룹이 없으면 만든다(멱등)
             더할 역할 그룹에 넣고, 뺄 역할 그룹에서 뺀다 (이미 그렇게 돼 있으면 성공으로 본다)
3. api DB  : project_role_binding 넣기 · 지우기 · keycloak_operation DONE · 감사 project.roles.update      ┐ 트랜잭션 ②
   실패    : FAILED 로 남기고 오류 — 같은 요청을 다시 하면 이어서 한다
```

- 2단계가 끝나기 전에는 사본이 바뀌지 않으므로, 실패하면 "늦게 열리는 쪽"으로만 틀린다(역할을 더할 때). 뺄 때는 Keycloak 에서 뺀 뒤 사본을 지운다.
- 프로젝트를 지우면 `/projects/<id>` 그룹을 하위째 지우고 바인딩을 지운다(같은 길, 멱등 키 `project-delete:{project id}`).
- **대사(계획):** 워크스페이스 대사(15분)가 `/projects/*/*` 그룹의 멤버와 바인딩을 견준다. 다르면 Keycloak 을 기준으로 사본을 고치고 감사에 남긴다.
- **규모:** 조직 그룹 수 = 1(`/projects`) + 역할을 준 프로젝트 수 × (1 + 실제로 쓰는 역할 수, 최대 4). 빈 역할 그룹은 만들지 않는다. 큰 워크스페이스에서 조직 그룹 조회 성능은 규모 시험에서 잰다.

---

<a id="pj-default"></a>
## 5. 기본 프로젝트 — "내 프로젝트"

moai-wiki 의 "내 위키"(`WikiService.ensureDefault`)와 같다.

| 항목 | 내용 |
|---|---|
| 언제 | 개인 워크스페이스를 만들 때 마지막 단계(7단계, [워크스페이스 설계 §8.2](03-workspace-identity.md#ws-login)) — `WorkspaceProvisioner` 가 `ProjectService.ensureDefault(workspaceId, ownerId, actor)` 를 부른다 |
| 무엇 | key `my`, 이름 "내 프로젝트", 설명 없음, 공개 범위 `WORKSPACE`, 만든 사람 = 가입한 사람 |
| 멱등 | 그 워크스페이스에 프로젝트를 만든 적이 한 번도 없을 때만 만든다(지운 것까지 센다 — `countEver`). 사람이 "내 프로젝트" 를 지운 뒤 다시 만들어지지 않는다 |
| 감사 | `project.create` (`details.default = true`) |
| 팀 워크스페이스 | 만들지 않는다 |
| 이행 | 이 기능을 넣기 전에 만든 개인 워크스페이스에도 한 번 채운다 — 프로젝트를 만든 적이 한 번도 없는 곳만(같은 `ensureDefault`, 기동 이행 또는 로그인 때 개인 워크스페이스 보장에서) |
| 이름 | 사람이 나중에 고칠 수 있다. key 는 다른 프로젝트처럼 바꿀 수 없다 |

---

<a id="pj-api"></a>
## 6. REST

경로는 `/moai-works-api/v1/workspaces/{workspace}/projects` 아래다. 웹 화면은 web-backend 의 `/api/v1/**` 로 같은 경로를 부른다.

| 일 | 메서드 · 경로 | 접근 어노테이션 | 비고 |
|---|---|---|---|
| 목록 | `GET /projects?archived=false` | `@WorkspaceApi(workspace.read)` | 내가 볼 수 있는 프로젝트(이름순). `archived=true` 면 보관한 것도 — 관리 권한이 있는 것만 실제로 나온다. 줄마다 `myActions`(2026-11-24 — `createIssue`: 열려 있고 `issue.create` — 일감 옮기기의 프로젝트 고르기가 쓴다) |
| 만들기 | `POST /projects` | `@WorkspaceApi(project.create)` | 201 + 상세. 감사 `project.create` |
| 상세 | `GET /projects/{project}` | `@ProjectApi(issue.read)` | `myPermissions` · `myActions` 를 담는다 |
| 설정 | `PATCH /projects/{project}` | `@ProjectApi(project.manage)` | 이름 · 설명 · 공개 범위. 감사 `project.update`(전 · 후) |
| 사무실 배경 (2026-12-14 일감 #1093) | `PUT /projects/{project}/office-theme` | `@ProjectApi(project.manage)` | 본문 `{value}` — `OfficeScene.THEMES` 여덟 가운데 하나 또는 null(자동), 밖이면 400 `INVALID_OFFICE_THEME`. 감사 `project.office_theme`(전 · 후). 설정 PATCH 와 따로 둔다(PATCH 는 설정을 통째로 바꿔 빠뜨리면 지워진다) |
| 보관 | `POST /projects/{project}/archive` | `@ProjectApi(project.delete)` | 본문 `{reason?}`(500자). 감사 `project.archive` |
| 복원 | `POST /projects/{project}/restore` | `@ProjectApi(project.delete)` | 감사 `project.restore` |
| 삭제 | `DELETE /projects/{project}?confirm={key}` | `@ProjectApi(project.delete)` | 보관한 것만. 204. 감사 `project.delete` |
| 역할 목록 | `GET /projects/{project}/roles` | `@ProjectApi(issue.read)` | 프로젝트 역할을 가진 사람과 역할들(준 사람 · 준 때 포함). 독자는 누가 프로젝트에 있는지 본다 |
| 역할 바꾸기 | `PUT /projects/{project}/roles/{userId}` | `@ProjectApi(project.manage)` | 본문 `{roles: [...]}` — 빈 목록 = 모두 뺌. 감사 `project.roles.update` |
| 모듈 목록 (2026-11-23) | `GET /projects/{project}/modules` | `@ProjectApi(issue.read)` | 쓰지 않는 것 포함, 순서대로 `[{key, name, description, position, active, issueCount, createdAt, updatedAt, rowVersion}]` — [§6-1](#pj-modules) |
| 모듈 더하기 | `POST /projects/{project}/modules` `{key, name, description?}` | `@ProjectApi(project.manage)` | 201 + 모듈(목록 끝). 감사 `project.module.create` |
| 모듈 고치기 | `PATCH /projects/{project}/modules/{key}` `{name?, description?, active?, rowVersion?}` | `@ProjectApi(project.manage)` | 준 것만. `active=false` 면 쓰지 않음. 감사 `project.module.update` |
| 모듈 순서 | `PUT /projects/{project}/modules/order` `{keys}` | `@ProjectApi(project.manage)` | key 전부를 새 순서대로. 결과는 모듈 전부. 감사 `project.module.reorder` |
| 에이전트 목록 (2026-11-25) | `GET /projects/{project}/agents` | `@ProjectApi(issue.read)` | 쓰는 것 먼저 · 이름순 `[{id, name, owner{id, username, displayName}, description, active, source, createdAt, openIssues, totalIssues, lastActivityAt, rowVersion}]` — [§6-2](#pj-agents) |
| 에이전트 더하기 | `POST /projects/{project}/agents` `{name, owner?, description?}` | `@ProjectApi(project.manage)` | 201 + 에이전트(`source = MANUAL`). `owner` 는 아이디(username), 비우면 부른 사람. 감사 `project.agent.create` |
| 에이전트 고치기 | `PATCH /projects/{project}/agents/{id}` `{description?, active?, owner?, rowVersion?}` | `@ProjectApi(project.manage)` | 준 것만. `active=false` 면 쓰지 않음. 이름은 바꾸지 않는다. 감사 `project.agent.update` |
| 고를 수 있는 사람 | `GET /projects/{project}/people?q=&limit=20` | `@ProjectApi(issue.read)` | 관리자 · 담당자로 고를 수 있는 사람 = 그 프로젝트의 독자인 활성 멤버(이름 · 이메일 앞부분으로 찾기, 최대 50). 일감 화면의 고르기 칸이 쓴다 |

**요청 · 응답 꼴** (moai-wiki `WikiController` · `WikiViews` 와 같은 모양)

```java
record CreateRequest(@NotBlank @Size(min = 2, max = 32) String key, @NotBlank @Size(max = 100) String name,
    @Size(max = 1000) String description, @NotNull Project.Visibility visibility) {}

record SettingsRequest(@NotBlank @Size(max = 100) String name, @Size(max = 1000) String description,
    @NotNull Project.Visibility visibility) {}

record SetRolesRequest(@NotNull @Size(max = 4) Set<String> roles) {}   // 역할 key 들

/** 목록 한 줄 */
record Summary(UUID id, String key, String name, String description, Project.Visibility visibility,
    Project.Status status, Instant updatedAt) {}

/**
 * 상세 (독자에게).
 * @param myPermissions 이 프로젝트에서 내가 가진 권한 코드 — 화면은 이것으로 단추를 숨기기만 한다(판정은 api)
 * @param myActions     권한 코드만으로는 알 수 없는 것 — createIssue(프로젝트가 열려 있고 issue.create 가 있다)
 */
record Detail(UUID id, String key, String name, String description, Project.Visibility visibility,
    Project.Status status, int issueCount, Instant createdAt, Instant updatedAt, Instant archivedAt,
    List<String> myRoles, List<String> myPermissions, List<String> myActions) {}

/** 역할 목록 한 줄 — grantedBy · grantedAt 은 가장 최근에 준 역할의 것 */
record Holder(UUID userId, String username, String displayName, List<String> roles, UUID grantedBy,
    Instant grantedAt) {}
```

- 설정 `PATCH` 는 moai-wiki 와 같이 `rowVersion` 을 받지 않는다(마지막에 쓴 것이 남는다). 동시 수정 검사는 일감에만 둔다.
- `issueCount` 는 지우지 않은 일감 수다(삭제 대화상자가 영향으로 보인다).

---

<a id="pj-modules"></a>
## 6-1. 모듈 (2026-11-23)

> 사용자(2026-11-23, 일감 #27): "프로젝트에서 모듈을 등록해서 항목을 관리하도록 하자" · "이슈 등록할 때 어떤 모듈을 수정 중인지도 알아야겠지?" · "이슈에 멀티로 관련 모듈을 등록할 수 있게 해 줘" · "등록 수정이겠지 당연히" — [FR-PRJ-012](../requirements/02-project.md#fr-prj-012). 일감 쪽은 [일감 설계 — 관련 모듈](05-issue.md#is-modules).

| 항목 | 규칙 |
|---|---|
| 무엇 | 프로젝트마다의 모듈 목록(예: moai-works — api · web-backend · web-frontend · infra · docs). 일감에 여럿 붙인다 |
| 표 | `project_module`(V21) — key(`module_key`) · 이름 · 설명 · 순서(`position`) · 쓰는지(`active`) · 만든 · 고친 사람 · 때(밀리초) · `row_version`. (프로젝트, key) 하나 |
| key | 영문 소문자로 시작하는 1~32자(소문자 · 숫자 · 하이픈), 하이픈으로 끝나지 않음(`ProjectModule.KEY_PATTERN` = DB CHECK). **바꾸지 않는다** — 목록 거르기(`module=`) · MCP 의 값이다. 일감에 붙일 때는 대소문자를 무시한다 |
| 이름 · 설명 | 이름 앞뒤 공백을 뺀 1~100자, 설명 500자까지(빈 글이면 없음) |
| 상한 | 한 프로젝트에 100개(409 `MODULE_LIMIT_REACHED`) |
| 지우기 없음 | 일감 유형처럼 **쓰지 않음**(`active = false`)으로만 둔다 — 새로 고를 수 없고(400 `MODULE_INACTIVE`) 이미 붙은 일감에는 남는다(그 일감을 고칠 때 그대로 둘 수 있다). 다시 쓰기(`active = true`)도 된다. DB 트리거(`project_module_protect`)가 행 지우기와 key · 프로젝트 바꾸기를 막는다 |
| 순서 | `PUT …/modules/order {keys}` — 모듈 key 전부를 한 번씩 새 순서대로(아니면 400 `INVALID_MODULE_ORDER`). 0 부터 다시 매긴다. 새 모듈은 끝. MCP `set_module(position)` 은 한 모듈을 그 자리로 옮기고 나머지는 차례를 지킨다 |
| 권한 | 보기 `issue.read`(독자 누구나 — 쓰지 않는 것 포함, 붙은 일감 수 함께). 더하기 · 고치기 · 순서 `project.manage`(REST `@ProjectApi(project.manage)`, 서비스 `ProjectModuleService` 도 다시 본다 — MCP 와 같은 판정). 보관한 프로젝트 409 `PROJECT_NOT_WRITABLE` |
| 동시 수정 | 고칠 때 `rowVersion` 을 주면 견준다(다르면 409 `CONCURRENT_UPDATE`, 지금 판을 함께). 화면은 늘 보낸다. MCP `set_module` 은 보내지 않는다 |
| 감사 | `project.module.create`(대상 `project_module` · id, key · 이름) · `project.module.update`(바뀐 항목 `fields` · 이름 전 · 후 · `active`) · `project.module.reorder`(대상 `project` · id, 새 순서 `keys`). `details.via` = WEB · MCP |
| 오류 | `INVALID_MODULE_KEY` · `INVALID_MODULE_NAME` · `MODULE_DESCRIPTION_TOO_LONG` · `INVALID_MODULE_ORDER`(400) · `MODULE_KEY_TAKEN` · `MODULE_LIMIT_REACHED`(409) · `MODULE_NOT_FOUND`(404) · 일감에 붙일 때 `UNKNOWN_MODULE` · `MODULE_INACTIVE`(400) |
| MCP | `list_modules`(일감 입구 · 프로젝트 관리 입구) · `set_module`(프로젝트 관리 입구 — 있으면 고치고 없으면 더함, `project.manage`). 지우기 도구는 없다([MCP 설계 §8.21](06-mcp.md#mc-t-modules)) |
| 화면 | 프로젝트 홈 「관리 ▾」의 "모듈"(2026-12-13 일감 #1076 전에는 프로젝트 메뉴 한 줄, `…/projects/:key/modules`, `ProjectModulesPage` — 메뉴는 `project.manage` 가 있는 사람에게만, 보기는 주소로 독자 누구나). 목록(이름 · key 칩 · "쓰지 않음" 칩 · 설명 · "일감 N건" 링크 — 그 모듈로 거른 일감 목록), 관리하는 사람에게 "모듈 추가" · 수정(`ModuleDialog`, key 잠김) · 위 · 아래 단추(끌어 옮기기 대신 — 터치 · 키보드에서도 된다) · 쓰지 않음 · 다시 쓰기 |

<a id="pj-agents"></a>
## 6-2. 에이전트 멤버 (2026-11-25)

> 사용자(2026-11-25, 일감 #285): "프로젝트 멤버에 에이전트 세션네임도 추가해줘" · "멤버는 사람, 에이전트 2가지로 나눠 지는거지" — [FR-PRJ-013](../requirements/02-project.md#fr-prj-013). 일감 쪽 세션 이름은 [일감 설계 — 에이전트 세션](05-issue.md#is-agent-session).

프로젝트 멤버는 두 가지다 — **사람**(프로젝트 역할을 받은 사람, [§4](#pj-roles))과 **에이전트**. 에이전트 멤버는 **계정이 아니라 이름표**다: 일감의 `agentSession` 이름 하나와 그 **주인**(그 에이전트를 돌리는 MCP 키의 주인)이다. 자기 권한이 없고 판정에 쓰이지 않는다 — 에이전트는 늘 주인의 MCP 키로, 주인의 권한으로 일한다. 그래서 "에이전트 계정(사람이 아닌 멤버)"을 두지 않는다는 [ADR-024](00-key-decisions.md#adr-024)(키는 모두 사람의 것)가 그대로다. 이 목록은 누가 · 어떤 이름으로 이 프로젝트에서 일하는지를 보이고, 일감의 세션 칸이 고를 이름을 준다.

| 항목 | 규칙 |
|---|---|
| 표 | `project_agent`(V29) — id · 프로젝트 · 이름 · 주인(`owner_user_id`, 옛 데이터에서 모르면 NULL) · 설명(200자까지) · 쓰는지(`active`) · 출처(`source` — `AUTO` · `MANUAL`) · 만든 때 · 만든 사람 · 고친 때 · 고친 사람 · `row_version` |
| 이름 | 일감 `agentSession` 과 같은 규칙(앞뒤 공백을 뺀 1~100자, 제어 문자 없음 — `ProjectAgent.normalizeName` 한 곳, 400 `INVALID_AGENT_SESSION`). 프로젝트 안에서 **대소문자 없이 하나**(고유 색인 `(project_id, lower(name))`, 409 `AGENT_NAME_TAKEN`). **바꾸지 않는다** — 일감의 세션 값과 잇는 열쇠다 |
| 자동 등록 | 일감에 세션 이름이 들어올 때(만들기 · 세션을 준 고치기 · 옮기기 — 옮긴 일감과 하위 일감의 세션, 웹 · MCP 모두) 그 프로젝트에 없으면 `AUTO` 로 등록한다 — 주인 = 그 일을 한 사람. 일감 쓰기와 같은 트랜잭션이고 `INSERT … ON CONFLICT (project_id, lower(name)) DO NOTHING` 이라 같은 이름이 동시에 와도 하나만 생긴다(`ProjectAgentService.register`). 쓰지 않는 에이전트의 이름이어도 **막지 않는다**(MCP 결과의 `AGENT_INACTIVE` 경고) |
| 손으로 | `project.manage` 가 더하고(`MANUAL` — 아직 일감이 없는 에이전트, 주인을 처음부터 정할 때) 설명 · 주인 · 쓰는지를 고친다. 주인은 이 워크스페이스의 활성 멤버(400 `PERSON_NOT_FOUND`)이고 이 프로젝트의 독자여야 한다(400 `USER_NOT_PROJECT_READER` — 읽지 못하는 사람의 키로는 여기서 일할 수 없다). 주인은 비울 수 없다 |
| 지우기 없음 | 쓰지 않음(`active = false`)으로 둔다 — 목록에 남고 다시 쓸 수 있다. DB 트리거(`project_agent_protect`)가 행 지우기와 이름 · 프로젝트 바꾸기를 막는다 |
| 일감 수 | 줄마다 그 이름의 일감(지운 것 빼고, 대소문자 없이) — `openIssues`(열린 상태 — 완료 · 종료 · 취소가 아닌 것, 확인 넷 포함) · `totalIssues` · `lastActivityAt`(그 일감들의 가장 늦은 `updated_at`). 이름 견주기는 늘 DB 의 `lower()` 로 한다(색인 · 목록 거르기와 같은 규칙) |
| 권한 | 보기 `issue.read`(프로젝트 역할 목록과 같다 — 독자 누구나). 더하기 · 고치기 `project.manage`(REST `@ProjectApi(project.manage)`, `ProjectAgentService` 도 다시 본다). 보관한 프로젝트 409 `PROJECT_NOT_WRITABLE`. MCP 도구는 없다(자동 등록은 일감 도구가 부르는 같은 서비스) |
| 동시 수정 | 고칠 때 `rowVersion` 을 주면 견준다(다르면 409 `CONCURRENT_UPDATE`). 화면은 늘 보낸다 |
| 감사 | `project.agent.create`(대상 `project_agent` · id, project · agent · source · owner · via, 자동이면 그 일감 번호 `number`) · `project.agent.update`(fields · 쓰는지 · 주인 전 · 후 · via). 자동 등록은 그 일감을 쓴 사람 · 경로(WEB · MCP)로 남는다 |
| 세션 이름 고르기 | `GET …/agent-sessions`(일감 양식 · 목록 거르기)는 쓰는 에이전트 멤버(일감이 없어도) 먼저, 그다음 일감이 있는 쓰지 않는 에이전트, 그다음 멤버가 아닌 쓰인 이름 — 줄마다 `registered` · `active`. 워크스페이스 목록(`/workspaces/{ws}/agent-sessions`)은 그대로 쓰인 이름만 |
| 채우기(V29) | 지금 일감(지운 것 빼고)에 쓰인 이름을 프로젝트마다 하나씩 `AUTO` 로. 글자는 가장 많은 일감이 쓴 것. 주인은 ① 그 이름의 일감에 **MCP 로 마지막으로 손댄 사람**(이력 `via = MCP` — 에이전트는 주인의 키로 일하므로 MCP 이력의 한 사람이 곧 키 주인이다) ② 없으면(사람이 웹에서 세션을 적었다) 그 이름의 가장 최근 일감을 만든 사람 ③ 그도 없으면 NULL. 만든 때는 그 이름이 처음 보인 때, 만든 사람은 NULL |
| MCP | `create_issue` · `update_issue` 결과의 `checks` — 새로 등록했으면 INFO `AGENT_REGISTERED`(주인 = 키 주인), 쓰지 않는 에이전트의 이름이면 WARN `AGENT_INACTIVE`. 이름은 `items` 에만([MCP 설계 §8.25](06-mcp.md#mc-t-guide)) |
| 화면 | 프로젝트 멤버 화면(`ProjectMembersPage`)의 탭 둘 — "사람 N" · "에이전트 M"(`?tab=agents`, `ProjectAgentsPanel` · `AgentDialog`). 에이전트 줄: 이름(고정폭 칩) · 주인 · 설명 · 열린 일감(그 세션 + 열린 상태로 거른 일감 목록 링크) · 모두 · 마지막 활동(상대 시각) · "쓰지 않음" · "자동 등록". 관리하는 사람에게 추가 · 수정(설명 · 주인, 이름 잠김) · 쓰지 않음 · 다시 쓰기. 비었으면 "에이전트가 MCP 로 이 프로젝트의 일감에서 일하면 저절로 생긴다"고 알린다. 탭 위 안내에 "에이전트는 주인의 권한으로 일한다". 일감 양식의 세션 칸은 쓰는 에이전트를 먼저 내미는 글 고르기 칸 |

<a id="pj-office"></a>
## 6-3. 회사 빌리지 · 팀 사무실 (2026-12-13)

> 사용자(2026-12-13, 일감 #1058): 「워크 스페이스는 회사인거야」 · 「그 빌리지에 팀별로 사무실 건물이 각자 따로 있어」 · 「에이전트 들은 사람회된 케릭터로 보여야 한다」 — [FR-ISS-033](../requirements/03-issue.md#fr-iss-033). 목업은 `docs/design/mockups/office-village.html` · `office.html` · `office-agent.html` · `office-report.html`(만드는 것 `gen_office.py`, 그림 자르기 `cut_chars.py`).

워크스페이스 = **회사 빌리지**, 프로젝트 = **팀 건물 · 팀 사무실**. 그림이 주인공이고 숫자는 유리 패널(HUD)에 얹는다 — 대시보드 꼴은 쓰지 않는다(사용자가 목업 v1 의 대시보드를 장면으로 바꾸게 했다). 읽기만 하고 저장하는 것은 없다.

| 항목 | 규칙 |
|---|---|
| 팀 사무실 | `GET …/projects/{project}/office` `@ProjectApi(issue.read)` — `OfficeService.office`. 에이전트 = 쓰는 에이전트 멤버([§6-2](#pj-agents)) + 열린 일감이 있는 이름(쓰지 않는 멤버 · 멤버가 아닌 옛 이름 포함, 대소문자 없이 하나). 줄마다 `mood` · `open` · `openByStatus` · `overdue` · `sharePercent`(에이전트 열린 일감 가운데 몫) · `loadRatio`(평균의 배수) · `now`(진행 · 테스트 · 확인완료 둘 가운데 우선순위 → 기한 → 번호) · `next`(6건) · `modules`(그 에이전트 열린 일감의 모듈과 수) · `done7d` · `doneByDay`(오늘 포함 7일, 완료일 기준) · `hours7d`(작업 시간 — 기록의 세션, 없으면 일감의 세션) · `lastActivityAt`. 사람(`humans`) = 열린 일감의 관리자 ∪ 보이는 에이전트의 주인 ∪ `project-admin` 을 받은 사람 — 관리 · 담당 수, 그 사람에게 온 요구사항 · 결과 확인요청 수, 가장 오래 기다린 것이 확인요청이 된 때(이력에서 지금 상태로 바뀐 마지막 줄), 주인인 에이전트 수. `modules` = 열린 일감이 있는 모듈 × 에이전트, `idleModules` = 쓰는데 열린 일감이 없는 모듈 수 |
| 막힘 · 대기의 까닭 (2026-12-13 사용자: 「막림, 대기 등은 어떤 이유로 막히고 대기중인지」) | 에이전트 줄의 `waits`(5건까지) · `waitCounts` — 진행 · 테스트 · 확인완료 둘이 아닌 열린 일감마다 `HOLD` 보류(`note` = 보류로 옮길 때 적은 까닭 — 이력에서 상태가 지금 값으로 바뀐 마지막 줄의 글, 앞 160자) · `REVIEW` 요구사항 · 결과 확인요청(`waitingOn` = 그 일감의 관리자, `note` = 확인할 것) · `PREDECESSOR` 아직 열린 선행 · 차단 일감이 있음(`blockedBy` — `issue_link` 의 PRECEDES · BLOCKS 에서 source 가 열린 것) · `NOT_STARTED` 등록만. `since` = 지금 상태가 된 때. 보류 · 확인요청 · 앞 일감 · 등록만 차례, 같으면 오래된 것부터. 화면은 캐릭터 이름표(툴팁 · 읽기 도구)에 한 줄(「보류 1 · 확인 대기 1 — 까닭: … — 김민준 의 확인을 기다림」), 자리 패널에 「왜 막혔나 · 왜 기다리나」 |
| 상태(`mood`) | 한 곳 `OfficeService.moodOf` — 열린 일감 0 → `IDLE`. 열린 일감이 있는 에이전트가 **둘 이상**이고 (평균의 2배 이상 또는 몫 50% 이상) → `OVERLOADED`. 진행 · 테스트 · 요구사항 확인완료 · 확인완료가 하나라도 → `WORKING`. 열린 일감이 모두 보류 · 요구사항 확인요청 · 확인요청 → `BLOCKED`. 그 밖(등록만) → `WAITING`. 평균은 보이는 에이전트 수로 나눈다 |
| 회사 빌리지 | `GET …/workspaces/{workspace}/village` `@WorkspaceApi(workspace.read)` — 보관하지 않은 프로젝트마다 `ProjectAccessService.contextFor` 로 독자인지 보고(프로젝트 목록과 같은 판정) `issue.read` 가 있는 것만 팀 사무실과 같은 셈을 줄여(`Team` — 열린 · 기한 넘김 · 나에게 온 확인요청 · 에이전트 수 · 일하는 에이전트 · 쏠림 이름과 몫 · 에이전트(이름 · 상태 · 열린) · 사람 넷). 일감이 많은 팀부터. `canCreateProject` 는 `project.create` — 빈 터 「+ 새 팀」 표시만(만들기 판정은 만들기 API) |
| MCP | 일감 입구 `get_project_office`(`OfficeMcpTools`) — 같은 서비스 · `issue.read`([MCP 설계 §8.35](06-mcp.md#mc-t-office)) |
| 그림 | Codex 이미지 생성으로 그린 캐릭터(에이전트 8 × 상태 5 + 얼굴, 관리자 2 × 보통 · 바쁨 + 얼굴) · 사무실 배경 5(네온 · 서재 · 로프트 · 노르딕 · 온실) · 마을 땅 · 건물 5 + 빈 터를 `web-frontend/public/office/` 에 둔다(webp, 모두 2.2MB). 고르기는 화면(`features/office/office-art.ts`)이 이름 해시로 — 프로젝트 key → 테마(건물과 사무실 배경이 짝), 에이전트 이름 → 캐릭터(한 팀 안에서는 다음 빈 번호로 겹치지 않게, 이름순으로 정해 늘 같다), 관리자 id → 둘 가운데 하나. 사용자가 고르는 것은 나중 일감 |
| 배경 고르기 · 밤 그림 (2026-12-14 일감 #1093 — 사용자: 「빌리지 배경도 여러개에서 선택하면 좋겠지」 · 「사무실도」) | 사무실 테마 여덟(`OfficeScene.THEMES` = 화면 `themes` — 네온 · 서재 · 로프트 · 노르딕 · 온실 · 카페 · 한옥 · 랩)과 빌리지 바탕 넷(`GROUNDS` — meadow · autumn · winter · harbor). 프로젝트 `office_theme`(비면 자동) · 워크스페이스 `village_ground`(비면 meadow) 열(V36). 고르기는 `PUT …/projects/{project}/office-theme`(`project.manage`) · `PUT …/village-ground`(`workspace.settings.manage`, [워크스페이스 설계](03-workspace-identity.md)) — 화면은 프로젝트 「관리 ▾ › 사무실 배경」 창 · 워크스페이스 설정의 「빌리지 바탕」 칸(`ScenePicker`). 나누기(`themesOf`): 고른 프로젝트는 그것, 고르지 않은 프로젝트는 고른 것들이 쓰지 않은 테마에서 key 순으로 겹치지 않게(모자라면 다시 겹침). 다크 모드는 같은 구도의 밤 그림 `-night.webp`(방 · 건물 · 빈 터 · 바탕 — 그림을 받지 못하면 낮 그림으로). 원본 PNG 를 webp · 작은 그림으로 바꾸는 것은 `mockups/office_art.py`(낮 · 밤 건물은 같은 자르기 상자) |
| 프로젝트 바꾸기 (2026-12-14 일감 #1097) | 프로젝트 홈 위치 줄의 프로젝트 이름 = `ProjectSwitcher` — 프로젝트 목록(`GET …/projects`, 서버가 거른 읽을 수 있는 열린 것)을 이름 · key 로 찾아 고르면 `projectPath` + 지금 `?view=`. 판정은 없다(목록이 이미 거른 것, 고른 프로젝트 홈이 다시 판정) |
| 표 칸의 상태 · 유형 (2026-12-16 일감 #1132 — 사용자: 「숫자들에 마우스오버하면 … 가독성 좋게 상태별로 몇개인지」 · 「일감 유형까지 보여야 겠다. 새기능, 버그, 기술조사 등등」) | `modules[]` 에 `byAgentStatus`(에이전트 → 상태 코드 → 수, 상태 차례 — `openByStatus` 와 같은 꼴) · `byAgentType`(에이전트 → 유형 key → 수, 많은 유형부터). REST `…/office` 와 MCP `get_project_office` 가 같다. 화면은 팀 리포트 「모듈 × 에이전트」 숫자 칸에 올리면 툴팁 — 에이전트 · 모듈, 상태별(상태 색 점) · 유형별(프로젝트 유형 이름) 수, 합계. 빈 칸은 툴팁 없음. 표 머리 캐릭터 · 쏠림 막대 칸은 세션 전체 이름(일감 #1131) |
| 자리 | 사무실 한 방(3:2)에 에이전트 여덟 — 앞줄 넷(가장 바쁜 에이전트가 가운데) · 뒷줄 넷, 오른쪽 유리방에 관리자 둘(더 있으면 「관리자 +N」, 리포트에 모두). 여덟을 넘으면 방을 더한다(넓은 화면은 아래, 좁은 화면은 옆). 빌리지는 한 블록에 여덟 자리(빈 터 포함), 넘으면 블록을 더한다. 자리는 그림의 % 라 장면 크기와 상관없이 책상 · 길 위에 있다 |
| 화면 | 사이드바 「오피스 빌리지」(워크스페이스 첫 화면 `/w/:slug`, `OfficeVillagePage` — 2026-12-13 일감 #1073 전에는 「빌리지」 `/w/:slug/village`) · 프로젝트 홈 첫 탭이자 기본 「팀 사무실」(`TeamOffice` — 2026-12-13 일감 #1076 전에는 둘째 탭 `?view=office`) · 옆 패널(`OfficeSheets` — 에이전트 자리 · 관리자 · 팀 리포트, 넓은 화면은 오른쪽 · 좁은 화면은 아래). 1분마다 다시 읽는다. 390px 에서는 장면을 높이 66vh 로 두고 옆으로 민다. 유리 패널은 테마의 종이 색(CSS 변수)을 비쳐 다크에서도 따라 바뀐다. 장면 위 색은 `theme/tokens.ts` 의 `officeScene` |
| 창 · 전체 화면 (2026-12-13 사용자: 「사무실 페이지에서 클릭하면 다른 페이지로 넘어가지 말고 팝업 페이지로 보여주고 전체 화면 전환기능도 넣어」) | 장면 · 패널 안에서 누른 일감은 일감 창(머리 · 사람 · 날짜 · 시간 · 모듈 · 설명), HUD 칩 · 「N건 모두 보기」 · 모듈 · 관리자의 목록은 일감 목록 창(20건씩, 줄을 누르면 그 위에 일감 창 — 닫으면 목록으로)으로 연다(`office-popups.tsx`, 기존 목록 API). 일감 화면 · 목록 화면으로는 창 머리의 단추로만 간다. 빌리지의 건물은 그 팀 사무실로 가고(장면을 고르는 것), 「← 회사 빌리지」도 그대로 간다. 전체 화면 단추는 장면을 창 전체 겹으로 띄우고(블록은 창 높이에 맞춤, 브라우저 전체 화면도 함께 청한다) 패널 · 창은 그 위에 열린다. Esc 나 브라우저가 전체 화면을 끝내면 같이 끝난다(창이 열려 있으면 창이 먼저 닫힌다). 좁은 화면에서 창은 화면을 채운다 |
| 오피스 빌리지로 합침 (2026-12-13 일감 #1073 — 사용자: 「프로젝트 메뉴랑 빌리지 메뉴 통합이 필요해 보여」 → 「빌리지쪽으로 통합」 · 「오피스 빌리지 로 명칭 변경」 · 「홈도 오피스 빌리지랑 통합」 · 「공수 집계 오피스 빌리지 탭으로 넣어」 · 「목록은 빌리지 화면으로 커서 다 되는거 아니야?」) | 사이드바의 홈 · 빌리지 · 프로젝트 · 공수 집계가 「오피스 빌리지」(`/w/:slug`) 하나다. 탭 **빌리지**(기본) · **공수 집계**(`?view=effort` — [일감 설계 공수 집계](05-issue.md#is-effort)의 `EffortReport` 그대로, 조건을 바꿔도 `view` 는 남는다) · **보관함**(`?view=archived`, `project.manage` · `project.delete` 가 있을 때만 — 복원 · 지우기). 프로젝트 목록 보기는 두지 않는다 — 건물이 같은 프로젝트(읽을 수 있는 열린 것)를 모두 보이고, 목록 카드의 주소 이름 · 설명 · 공개 범위 · 수정일은 건물 카드(마우스를 올리면)에 싣는다(사이드바가 읽은 프로젝트 목록을 같이 쓴다). 지정 멤버만 읽는 프로젝트는 이름표에 자물쇠. 「새 프로젝트」 단추 · 빈 터 「+ 새 팀」은 그 자리에서 만들기 창(`project.create` 일 때만, 휴대폰은 + 단추). HUD 에 멤버 수(넓은 화면, `member.read` 면 멤버 화면으로) · 대기 중인 가입 신청(`member.request.review` 이고 있을 때 — 신청 화면으로). 예전 홈의 회사 정보(공개 범위 · 가입 방식 · 주소 · 만든 날)와 **내 역할과 할 수 있는 일**은 회사 카드를 누르면 창(`WorkspaceInfoDialog`). 예전 주소 `/village` · `/projects`(`?tab=archived` → 보관함, `?new=1` 그대로) · `/effort`(조건 그대로 → 공수 집계 탭)는 `LegacyVillageRedirect` 가 돌린다. 멤버는 워크스페이스의 것이라 넣지 않는다 — 사이드바 「관리」 묶음(일감 #1074, [WEB-DESIGN.md](../../WEB-DESIGN.md)) |
| 프로젝트 홈 · 사이드바 정리 (2026-12-13 일감 #1076 — 사용자: 「오피스 빌리지 틀어가면 프로젝트별 사무실이 있고 그 메뉴에 일감 탭이 있는건?」 · 「팀 사무실이 첫번째」 · 「왼쪽 프로젝트 메뉴는 제거 해도 될것 같아」 · 「오피스 빌리지 페이지에 , 빌리지, 일감, 공수집계, 보관함 탭으로」 · 「프로젝트 들어가면 팀사무실, 일감, WBS, 칸반보드」 · 「여기 상단 메뉴 정리좀 하고」 · 「워크스페이스모두, 주소이름 이건 여기에 표시 해야해?」) | **오피스 빌리지 탭**은 빌리지 · **일감**(`?view=issues` — 워크스페이스 일감 목록 `IssueList` 그대로, 사이드바 「일감」 메뉴는 없앰 · 예전 `/issues?…` 는 조건 그대로 돌린다 · 일감 하나의 주소 `/issues/:number` 는 그대로) · 공수 집계 · 보관함. **프로젝트 홈 탭**은 팀 사무실(기본, `view` 없음) · 일감(`?view=list`) · WBS · 칸반 보드 · 공수(`?view=effort` — 예전 `…/effort` 는 조건 그대로 돌린다). view 없이 목록 조건만 단 예전 링크(`?status=…`)는 일감 탭으로 연다(`project-views.ts`). 목록을 뜻하는 링크(모듈의 「일감 N건」 · 에이전트의 열린 일감 · 일감 보기의 프로젝트 · 새 일감 취소 · 팝업의 「모두 보기」)는 `projectIssuesPath`(`?view=list`). 머리의 단추는 「새 일감」 · **「관리 ▾」** — 위에 공개 범위 · 주소 이름(머리 아래 칩 줄은 없앰), 멤버 · 모듈 · 일감 템플릿(모듈 · 템플릿은 `project.manage` 일 때만) · 설정 · 보관. 본문 위 프로젝트 메뉴 한 줄은 없앴다 — 프로젝트 첫 화면이 아닌 곳(멤버 · 모듈 · 일감 템플릿 · 일감 보기)에는 「← 프로젝트 이름」 한 줄만(일감 보기면 새 일감 + 단추도). 사이드바의 「프로젝트」 칸도 없앴다 — 사이드바는 「오피스 빌리지」 · 「관리」 묶음뿐이고, 프로젝트 · 일감 화면에서는 「오피스 빌리지」가 강조된다(`nav.alsoActive`). 위치 줄(일감 #1077 — 사용자 「워크스페이스명 > 프로젝트명 으로 하고 클릭하면 이동해얒? 워크스페이즈 명 클릭하별 빌리지로」): 프로젝트 홈 머리의 작은 글씨와 안쪽 화면 위 줄은 「워크스페이스 이름 › 프로젝트 이름」(`ProjectCrumbs`, `nav` 「위치」) — 워크스페이스는 오피스 빌리지로, 프로젝트는 그 홈으로 간다 |

---

<a id="pj-audit"></a>
## 7. 감사

| 행동 | 대상 | `details` |
|---|---|---|
| `project.create` | `project` · id | key · name · visibility · (기본 프로젝트면) `default: true` |
| `project.update` | `project` · id | key · 바뀐 값의 `before` · `after` |
| `project.office_theme` (2026-12-14) | `project` · id | key · before · after(비면 자동) |
| `project.archive` | `project` · id | key · reason |
| `project.restore` | `project` · id | key |
| `project.delete` | `project` · id | key · name · 일감 수 |
| `project.roles.update` | `project` · id | key · 받는 사람(userId) · 역할 `before` · `after` |
| `project.module.create` (2026-11-23) | `project_module` · id | project · module(key) · name · via |
| `project.module.update` | `project_module` · id | project · module · fields · (이름이 바뀌면) nameBefore · name · (쓰는지가 바뀌면) active · via |
| `project.module.reorder` | `project` · id | project · keys(새 순서) · via |
| `project.agent.create` (2026-11-25) | `project_agent` · id | project · agent(이름) · source(`AUTO` · `MANUAL`) · owner(아이디) · via · (자동이면) number(그 이름이 들어온 일감) |
| `project.agent.update` | `project_agent` · id | project · agent · fields · (쓰는지가 바뀌면) active · (주인이 바뀌면) ownerBefore · owner · via |

- 업무와 같은 트랜잭션에 남긴다(지금 `AuditService`) — 감사 저장이 실패하면 그 쓰기도 되돌린다. 워크스페이스 · 주체 · 경로 · IP 를 함께 남긴다. 프로젝트 만들기 · 설정 · 보관 · 역할은 MCP 로 열지 않으므로 경로는 늘 웹이다. 모듈 관리는 MCP(`set_module`)로도 하므로 `details.via` 에 WEB · MCP 를 적는다.
- 감사 화면(지금 있음)에서 대상 종류 `project` 로 거를 수 있게 한다(`audit.read`).

---

<a id="pj-screens"></a>
## 8. 화면

moai-wiki 의 위키 화면 구조를 그대로 쓴다(`features/wiki/*` → `features/project/*`). 반응형(390px · 데스크톱)과 메뉴 자리는 [WEB-DESIGN.md](../../WEB-DESIGN.md)를 따른다.

| 주소 | 화면 (컴포넌트) | 내용 | moai-wiki |
|---|---|---|---|
| `/w/:slug/projects` (2026-12-13 부터 오피스 빌리지로 돌림 — [§6-3](#pj-office)) | 프로젝트 목록 (`ProjectsPage` — 없앰. 보관함은 `ProjectLists.tsx` 의 `ArchivedProjects`) | 탭 **진행 중** · **보관함**(관리 권한이 있을 때만). 카드(`ProjectCards`) — 이름 · key · 설명 · 공개 범위 칩 · 일감 수 · 고친 때. "새 프로젝트" 단추(`project.create`) | `WikisPage` · `WikiCards` |
| (대화상자) | 만들기 · 설정 (`ProjectDialog`) | key(만들 때 이름에서 제안 · 규칙을 입력 자리에서 알림, 설정에서는 읽기 전용) · 이름 · 설명 · 공개 범위. 설정 모드에서 `RESTRICTED` 로 바꾸면 "역할이 없는 멤버는 볼 수 없게 된다" 를 알린다 | `WikiDialog` |
| (대화상자) | 삭제 (`RemoveProjectDialog`) | 영향(일감 수)을 보이고, key 를 그대로 쳐야 지우기 단추가 켜진다 | `RemoveWikiDialog` |
| (훅) | 보관 · 복원 · 지우기 · 설정 (`use-project-actions`) | 동작을 한 곳에 두고, 뒤에 목록 · 상세 질의를 고친다 | `use-wiki-actions` |
| `/w/:slug/projects/:projectKey` | 프로젝트 틀 (`ProjectLayout`) | 상세를 읽어(독자가 아니면 api 가 404 → "프로젝트를 찾을 수 없습니다") 문맥(`project-context`)으로 내려준다. 머리에 이름 · 공개 범위 칩 · 메뉴(일감 · 멤버 · 설정 · 보관 · 삭제 — 권한대로). 보관한 프로젝트면 "보관됨" 띠와 복원 단추 | `WikiLayout` · `wiki-context` |
| `…/:projectKey` (`''`) | 프로젝트 홈 (`ProjectHomePage`) | **일감 목록**(필터 · 정렬 · 페이지) — [일감 설계 §16](05-issue.md#is-screens). 탭 목록 · WBS · 칸반 · 팀 사무실(2026-12-13, [§6-3](#pj-office)) | `WikiHomePage` |
| `/w/:slug` (2026-12-13, 일감 #1073) | 오피스 빌리지 (`OfficeVillagePage`) | [§6-3](#pj-office) — 팀(프로젝트)마다 건물, 누르면 그 팀 사무실(프로젝트 홈의 기본 탭). 탭 빌리지 · 일감 · 공수 집계 · 보관함(일감 #1076). 예전 `/village` · `/projects` · `/effort` · `/issues` 는 돌린다 | (없음 — moai-works 에만) |
| `…/:projectKey/issues/new` · `issues/:number` · `issues/:number/edit` | 일감 만들기 · 보기 · 고치기 | [일감 설계 §16](05-issue.md#is-screens) | `new` · `p/:pageSlug` · `p/:pageSlug/edit` |
| `…/:projectKey/modules` (2026-11-23) | 프로젝트 모듈 (`ProjectModulesPage` · `ModuleDialog`) | [§6-1](#pj-modules) — 목록 · 더하기 · 수정 · 순서 · 쓰지 않음. 메뉴는 `project.manage` 가 있는 사람에게만, 보기는 독자 누구나 | (없음 — moai-works 에만) |
| `…/:projectKey/members` | 프로젝트 멤버 (`ProjectMembersPage`) | 탭 둘(2026-11-25) — **사람**: 역할을 가진 사람 표(이름 · 역할 칩들) · "사람 더하기"(워크스페이스 멤버 고르기 + 역할) · 역할 바꾸기 · 빼기, 줄 수 없는 역할은 꺼 두고 이유를 보인다. **에이전트**(`?tab=agents`): [§6-2](#pj-agents). `project.manage` 가 없으면 보기만 | (위키 역할 화면 — moai-wiki 도 같은 자리에 둔다) |

- 사이드바: 2026-12-13 일감 #1076 부터 「프로젝트」 칸이 없다 — 프로젝트는 오피스 빌리지의 건물로 고르고, 프로젝트 · 일감 화면에서는 「오피스 빌리지」를 강조한다(그 전에는 moai-wiki 의 위키 목록처럼 볼 수 있는 프로젝트를 늘어놓았다). 개인 워크스페이스에서는 "내 프로젝트" 로 바로 간다.
- 없거나 볼 수 없는 프로젝트는 같은 "프로젝트를 찾을 수 없습니다" 화면이다. 390px · 데스크톱에서 가로 스크롤 없이 쓴다. ko/en, 다크 모드.
- 주소 도우미: `app/routes.tsx` 에 `villagePath`(오피스 빌리지 · 보기 — 예전 `projectsPath`) · `projectPath` · `projectMembersPath` · `projectModulesPath` · `issuePath` · `issueEditPath` · `newIssuePath` (moai-wiki 의 `wikisPath` · `wikiPath` · `pagePath` … 자리).
- 단추 숨기기는 상세의 `myPermissions` · `myActions` 로 한다(`projectCan(detail, code)`). 판정은 api 가 한다.
- 다국어 리소스는 `workspace` 이름공간의 `projects.*`(목록 · 대화상자)와 새 `issue` 이름공간(일감 화면).

---

<a id="pj-tests"></a>
## 9. 시험

api 자동 테스트(진짜 DB · 가짜 Keycloak, 지금 틀)에 더한다.

| 묶음 | 꼭 넣을 경우 |
|---|---|
| 만들기 | 소유자 · 관리자 → 201. 큐레이터 · 멤버 → 403. key 모양 · 예약어 → 400. 같은 key → 409. 지운 프로젝트의 key 다시 쓰기 → 201 |
| 독자 | `RESTRICTED` 프로젝트: 역할 없는 멤버 · 큐레이터 → 상세 · 목록 · 일감 모두 404. 소유자 · 관리자 → 보인다. `project-reader` 를 받으면 보이고, 빼면 다음 요청부터 404 |
| 권한 합치기 | 멤버 + `project-editor` → 그 프로젝트에서만 일감을 만든다(다른 프로젝트는 403). 큐레이터 + `project-reader` → 큐레이터 코드가 그대로 |
| 상태 | 보관 → 독자에게 404, 관리자에게 보인다. 삭제하면 프로젝트 역할 그룹 · 바인딩이 사라진다. 보관한 프로젝트에 일감 만들기 → 409 `PROJECT_NOT_WRITABLE`. 보관하지 않고 삭제 → 409. 확인 key 가 다르면 → 400. 삭제 뒤 → 모두 404 |
| 역할 | `project-admin` 이 `project-admin` 을 준다 → 된다. `project-curator` 가 역할을 준다 → 403(`project.manage` 없음). 활성 멤버가 아닌 사람에게 → 404 `MEMBER_NOT_FOUND`. Keycloak 그룹 가입 · 사본이 함께 바뀐다. 같은 요청을 다시 → 변화 없음. Keycloak 이 중간에 실패한 뒤 다시 → 이어서 끝난다 |
| 멤버 떠남 | 멤버를 제거하면 그 사람의 프로젝트 역할 바인딩 · 그룹 가입이 모두 빠진다 |
| 기본 프로젝트 | 가입 → "내 프로젝트"(key `my`, `WORKSPACE`)가 하나. 다시 돌려도 하나. 지운 뒤 다시 돌려도 생기지 않는다. 이행이 프로젝트가 없던 옛 개인 워크스페이스에만 채운다 |
| 감사 | 만들기 · 설정 · 보관 · 복원 · 삭제 · 역할 바꾸기마다 한 줄 |
| 모듈 (`ProjectModuleTest`, 2026-11-23) | 큐레이터 · 멤버의 더하기 · 고치기 · 순서 → 403, 독자는 목록. 프로젝트 관리자 역할을 받으면 관리. key · 이름 · 설명 검사 · 같은 key 409(다른 프로젝트는 된다). 쓰지 않음 → 목록에 남고 다시 쓴다. 지우기 · key 바꾸기는 api · DB 트리거가 막는다. 순서는 전부를 한 번씩. 보관 409. 감사 create · update · reorder(WEB · MCP). MCP `set_module` 권한 · 더하기 · 고치기 · 자리 |
| 에이전트 멤버 (`ProjectAgentTest` · `ProjectAgentMigrationTest`, 2026-11-25) | 만들기 · 고치기 · 옮기기(하위 일감 포함)에서 자동 등록(주인 = 한 사람) · 대소문자만 다른 이름은 하나 · 같은 이름을 동시에 넣어도 하나 · 손으로 더하기(주인 기본 = 나) · 이름 · 설명 · 주인 검사 · 설명 · 주인 · 쓰는지 고치기 · 낡은 판 409 · 지우기 · 이름 바꾸기는 api · DB 가 막는다 · 일감 수(열린 = 확인 상태 포함, 지운 일감 빼고) · 큐레이터 · 멤버 403 · 바깥 사람 404 · 독자가 아닌 주인 400 · 보관 409 · 감사(AUTO · MANUAL · update) · MCP `AGENT_REGISTERED` · `AGENT_INACTIVE`(막지 않음) · 세션 이름 고르기 순서 · V29 채우기(글자 · 주인 · 지운 일감 · 프로젝트마다) |
| 기동 검사 | `{project}` 없는 경로에 `@ProjectApi` → 기동 실패 |

---

<a id="pj-diff"></a>
## 10. moai-wiki 대응과 다른 점

| moai-wiki | moai-works | 다른 점 |
|---|---|---|
| `wiki` (V5) | `project` (V2) | `root_create` · `max_security_level` · `language` · `PAUSED` · `BLOCKED` 없음. `issue_seq` 더함 |
| `WikiAccessService` · `@WikiApi` · `WikiContext` | `ProjectAccessService` · `@ProjectApi` · `ProjectContext` | moai-wiki 코드는 위키 역할이 아직 없어 `isReader` 가 공개 범위 · 소유자 · 관리자만 본다. moai-works 는 처음부터 프로젝트 역할을 넣는다 |
| `WikiService.create · update · archive · restore · delete · ensureDefault` | `ProjectService` 의 같은 이름 | 같다. 오류 code 의 `WIKI` → `PROJECT` |
| `WikiViews.Detail.myActions = [createRootPage]` | `myActions = [createIssue]` | 최상위 만들기 정책이 없다 |
| 위키 역할(설계, 코드 없음) `/wikis/<id>/<role>` · `wiki_role_binding` | 프로젝트 역할 `/projects/<id>/<role>` · `project_role_binding` + API · 멤버 화면 | **그룹에 클라이언트 역할을 매핑하지 않는다**를 적었다 — moai-wiki 도 위키 역할을 만들 때 같게 한다 |
| `WikisPage` · `WikiDialog` · `RemoveWikiDialog` · `WikiLayout` · `WikiHomePage` · `use-wiki-actions` | `ProjectsPage` · `ProjectDialog` · `RemoveProjectDialog` · `ProjectLayout` · `ProjectHomePage` · `use-project-actions` | 프로젝트 홈은 페이지 트리 대신 일감 목록이다 |
| 보관한 위키를 관리자만 본다 | 같다 | 보관한 프로젝트의 일감 쓰기는 409 `PROJECT_NOT_WRITABLE` 로 막는다(읽기 전용) |

---

**관련 문서:** [워크스페이스 · 권한](03-workspace-identity.md) · [일감](05-issue.md) · [MCP](06-mcp.md) · [데이터 모델](02-data-model.md) · [핵심 설계 결정](00-key-decisions.md) · [프로젝트 요구사항](../requirements/02-project.md) · [SECURITY.md](../../SECURITY.md)

[← 이전: 워크스페이스 · 계정 · 권한](03-workspace-identity.md) | [다음: 일감 →](05-issue.md)
