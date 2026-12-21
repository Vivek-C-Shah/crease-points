import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from .adapters.scorecard import ScorecardPayload


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# auth
class OtpStart(BaseModel):
    phone: str


class OtpVerify(BaseModel):
    phone: str
    code: str = Field(min_length=4, max_length=8)
    name: str | None = Field(default=None, max_length=80)


class UserOut(ORM):
    id: uuid.UUID
    phone: str
    name: str | None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class MeUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=80)


# teams
class TeamCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    cricheroes_team_name: str | None = None
    cricheroes_team_id: str | None = None


class TeamUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    cricheroes_team_name: str | None = None
    cricheroes_team_id: str | None = None


class TeamOut(ORM):
    id: uuid.UUID
    name: str
    cricheroes_team_name: str | None
    cricheroes_team_id: str | None


class MyTeamOut(TeamOut):
    my_role: str
    my_player_id: uuid.UUID


# players
class PlayerOut(ORM):
    id: uuid.UUID
    display_name: str
    cricheroes_player_id: str | None
    aliases: list[str]
    role: str
    user_id: uuid.UUID | None


class PlayerCreate(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)
    cricheroes_player_id: str | None = None


class PlayerUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=80)
    cricheroes_player_id: str | None = None
    aliases: list[str] | None = None
    role: str | None = Field(default=None, pattern="^(admin|member)$")


class MergeIn(BaseModel):
    from_player_id: uuid.UUID
    into_player_id: uuid.UUID


# invites
class InviteCreate(BaseModel):
    phone: str | None = None
    player_id: uuid.UUID | None = None
    max_uses: int = Field(default=1, ge=1, le=100)
    expires_in_hours: int = Field(default=72, ge=1, le=24 * 30)


class InviteOut(BaseModel):
    token: str
    link: str
    whatsapp_url: str
    message: str
    expires_at: datetime
    max_uses: int


class InvitePreview(BaseModel):
    team_id: uuid.UUID
    team_name: str
    player_name: str | None
    valid: bool


# rules
class RulesetOut(ORM):
    id: uuid.UUID
    version: int
    rules: dict
    is_active: bool
    created_at: datetime


class RulesIn(BaseModel):
    rules: dict


# matches
class MatchCreate(BaseModel):
    opponent: str | None = None
    played_at: date | None = None
    season: str | None = None
    source_url: str | None = None
    cricheroes_match_id: str | None = None


class MatchUpdate(BaseModel):
    opponent: str | None = None
    played_at: date | None = None
    season: str | None = None
    source_url: str | None = None


class MatchOut(ORM):
    id: uuid.UUID
    opponent: str | None
    played_at: date | None
    season: str | None
    status: str
    source_url: str | None
    cricheroes_match_id: str | None
    fetched_at: datetime | None
    published_at: datetime | None
    ingest_warnings: list[str]


class IngestIn(BaseModel):
    payload: ScorecardPayload
    our_team: str | None = None


class StatsOverride(BaseModel):
    overrides: dict[str, float | int | bool]


class EventCreate(BaseModel):
    player_id: uuid.UUID
    rule_id: str
    count: int = Field(default=1, ge=1, le=20)
    note: str | None = Field(default=None, max_length=300)


class EventOut(ORM):
    id: uuid.UUID
    player_id: uuid.UUID
    rule_id: str
    count: int
    note: str | None
    created_at: datetime


class LedgerRowOut(ORM):
    rule_id: str
    label: str
    units: float
    points: float
    source: str
    category: str


class PlayerPoints(BaseModel):
    player_id: uuid.UUID
    display_name: str
    total: float
    rows: list[LedgerRowOut]
    stats: dict
    overrides: dict = Field(default_factory=dict)  # admin corrections already inside stats


class MatchDetail(BaseModel):
    match: MatchOut
    players: list[PlayerPoints]
    events: list[EventOut]
    manual_rules: list[dict]


class LeaderRow(BaseModel):
    player_id: uuid.UUID
    display_name: str
    points: float
    matches: int


class FieldSheetIn(BaseModel):
    """{player_id: {rule_id: count}}. Sets absolute counts; 0 removes."""
    counts: dict[uuid.UUID, dict[str, int]]
